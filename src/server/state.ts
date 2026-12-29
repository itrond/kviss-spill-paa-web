// Spillerens tilstand, i én signert httpOnly-kapsel. Holdes liten: en
// informasjonskapsel tåler rundt 4 kB, og innloggingen tar det meste.

import type { A } from '../shared/score.ts';
import type { Tokens } from './supabase.ts';

export interface State {
  /** Dagen svarene gjelder (YYYY-MM-DD). Ny dag = ny runde. */
  d: string | null;
  /** Svarene så langt, i samme format som appen (null = ikke svart / tiden gikk ut). */
  a: (A | null)[];
  /** «Mer eller mindre»: valgene i spørsmålet som spilles nå. */
  st: { n: number; picks: boolean[] } | null;
  /** Anonym innlogging (lages først ved innleveringen). */
  s: Tokens | null;
  /** Runden er levert. */
  sub: boolean;
  /** Når spørsmål n ble åpnet (ms), for samlet svartid. */
  t: number | null;
  /** Samlet svartid i sekunder. */
  sec: number;
}

export const emptyState = (): State => ({ d: null, a: [], st: null, s: null, sub: false, t: null, sec: 0 });

const isTokens = (v: unknown): v is Tokens =>
  !!v && typeof v === 'object' && typeof (v as Tokens).access === 'string' && typeof (v as Tokens).refresh === 'string' && typeof (v as Tokens).expires === 'number';

export function parseState(v: unknown): State {
  const s = emptyState();
  if (!v || typeof v !== 'object') return s;
  const o = v as Record<string, unknown>;
  if (typeof o.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.d)) s.d = o.d;
  if (Array.isArray(o.a)) s.a = o.a.slice(0, 20).map((x) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as A) : null));
  if (o.st && typeof o.st === 'object') {
    const st = o.st as Record<string, unknown>;
    if (Number.isInteger(st.n) && Array.isArray(st.picks) && st.picks.every((p) => typeof p === 'boolean')) {
      s.st = { n: st.n as number, picks: (st.picks as boolean[]).slice(0, 10) };
    }
  }
  if (isTokens(o.s)) s.s = o.s;
  s.sub = o.sub === true;
  if (typeof o.t === 'number') s.t = o.t;
  if (typeof o.sec === 'number' && o.sec >= 0) s.sec = Math.min(o.sec, 24 * 3600);
  return s;
}

export const stateToJson = (s: State): unknown => s;
