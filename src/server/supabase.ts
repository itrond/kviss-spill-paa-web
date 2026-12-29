// Supabase fra serveren: de samme databasefunksjonene som appen bruker.
//
// Nøkkelen er den offentlige anon-nøkkelen (den samme som i appen og på
// kviss.games). Nettleseren ser aldri noe herfra; innloggingen er anonym og
// ligger i en signert, httpOnly kapsel hos spilleren.

import type { A, Q } from '../shared/score.ts';

export const SUPABASE_URL = 'https://ldgcnxqxlnlvsygmnrze.supabase.co';
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxkZ2NueHF4bG5sdnN5Z21ucnplIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk1MzEyNDQsImV4cCI6MjA5NTEwNzI0NH0.hqR5jiSEPCAHG2I-yJMO73sgWSuNdYmuEyTK1_W3i84';

export interface Tokens {
  access: string;
  refresh: string;
  /** Sekunder siden epoch. */
  expires: number;
}

/** Dagens kviss (`kviss_today`). */
export interface Today {
  day: string;
  questions: Q[];
  maxPoints: number;
  players: number;
  best: number | null;
  average: number | null;
  secondsToNext: number;
  /** Min levering i dag (med innlogging), ellers null. */
  mine: { total: number; rank: number | null; rounds: { points: number; tier: string }[] } | null;
}

/** Svaret fra `kviss_submit`. */
export interface Board {
  players: number;
  maxPoints: number;
  rank: number | null;
  total: number | null;
  beatPct: number | null;
  average: number | null;
  rounds: { points: number; tier: string }[];
}

/** Alt serveren trenger av Supabase. Egen grense så den kan byttes i tester. */
export interface Backend {
  today(tokens?: Tokens | null): Promise<Today | null>;
  submit(day: string, answers: (A | null)[], seconds: number | null, tokens: Tokens): Promise<Board | null>;
  signUp(): Promise<Tokens | null>;
  refresh(refreshToken: string): Promise<Tokens | null>;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rounds = (v: unknown) =>
  (Array.isArray(v) ? v : []).map((r) => ({ points: num((r as Q)?.points) ?? 0, tier: String((r as Q)?.tier ?? 'bom') }));

export function parseToday(j: unknown): Today | null {
  if (!j || typeof j !== 'object') return null;
  const o = j as Q;
  if (typeof o.day !== 'string' || !Array.isArray(o.questions)) return null;
  const mine = o.mine && typeof o.mine === 'object' ? (o.mine as Q) : null;
  return {
    day: o.day,
    questions: o.questions.filter((q): q is Q => !!q && typeof q === 'object'),
    maxPoints: num(o.maxPoints) ?? 100 * o.questions.length,
    players: num(o.players) ?? 0,
    best: num(o.best),
    average: num(o.average),
    secondsToNext: num(o.secondsToNext) ?? 0,
    mine: mine ? { total: num(mine.total) ?? 0, rank: num(mine.rank), rounds: rounds(mine.rounds) } : null,
  };
}

export function parseBoard(j: unknown): Board | null {
  if (!j || typeof j !== 'object') return null;
  const o = j as Q;
  const me = o.me && typeof o.me === 'object' ? (o.me as Q) : {};
  return {
    players: num(o.players) ?? 0,
    maxPoints: num(o.maxPoints) ?? 700,
    rank: num(me.rank),
    total: num(me.total),
    beatPct: num(me.beatPct),
    average: num(o.average),
    rounds: rounds(me.rounds),
  };
}

function parseTokens(j: unknown): Tokens | null {
  if (!j || typeof j !== 'object') return null;
  const o = j as Q;
  if (typeof o.access_token !== 'string' || typeof o.refresh_token !== 'string') return null;
  const expires = num(o.expires_at) ?? Math.floor(Date.now() / 1000) + (num(o.expires_in) ?? 3600);
  return { access: o.access_token, refresh: o.refresh_token, expires };
}

async function authPost(path: string, body: unknown): Promise<Tokens | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.ok ? parseTokens(await res.json()) : null;
  } catch {
    return null;
  }
}

async function rpc(fn: string, params: Record<string, unknown>, tokens?: Tokens | null): Promise<unknown> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${tokens?.access ?? ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      console.error(`Kviss: ${fn} ${res.status} ${(await res.text()).slice(0, 200)}`);
      return null;
    }
    const text = await res.text();
    return text ? (JSON.parse(text) as unknown) : null;
  } catch (e) {
    console.error(`Kviss: ${fn}`, e);
    return null;
  }
}

export const supabase: Backend = {
  async today(tokens) {
    return parseToday(await rpc('kviss_today', {}, tokens));
  },
  async submit(day, answers, seconds, tokens) {
    return parseBoard(await rpc('kviss_submit', { p_day: day, p_answers: answers, p_on_board: false, p_seconds: seconds }, tokens));
  },
  // `client` havner i auth.users.raw_user_meta_data: admin skiller nett fra app.
  signUp: () => authPost('signup', { data: { client: 'web' } }),
  refresh: (refreshToken) => authPost('token?grant_type=refresh_token', { refresh_token: refreshToken }),
};
