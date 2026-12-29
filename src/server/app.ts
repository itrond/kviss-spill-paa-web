// Ruteren. Alt er servergenerert: hver adresse gir ferdig HTML, og svarene
// sendes som vanlige skjema (POST). Spillerens tilstand ligger i én signert
// httpOnly-kapsel; innloggingen mot Supabase er anonym og skjer på serveren,
// først når runden leveres.
//
//   GET  /                    forsiden: dagens kviss
//   GET  /spill               videre dit spilleren er
//   GET  /sporsmal/:n         spørsmålet, eller fasiten om det er besvart
//   POST /sporsmal/:n         svaret på spørsmål n
//   POST /sporsmal/:n/steg    «Mer eller mindre»: ett valg, gir neste verdi (JSON)
//   GET  /resultat            leverer runden (første gang) og viser resultatet
//   POST /prov                forhåndsvisning av ett spørsmål (admin, i en iframe)
//   POST /prov/steg           «Mer eller mindre» i forhåndsvisningen (JSON)

import { stepResult, toCanonical } from '../shared/play.ts';
import { type A, type Q, scoreAnswer } from '../shared/score.ts';
import { parseCookies, serializeCookie, sign, verify } from './cookie.ts';
import { emptyState, parseState, type State, stateToJson } from './state.ts';
import { type Backend, supabase, type Today, type Tokens } from './supabase.ts';
import { introPage, questionPage, revealPage } from './views/game.ts';
import { messagePage, resultPage } from './views/result.ts';

export interface Deps {
  backend: Backend;
  /** Hemmeligheten kapselen signeres med. */
  secret: string;
  now(): number;
  /** Adressene som kan vise forhåndsvisningen i en iframe (admin). */
  previewAncestors?: string;
}

const COOKIE = 'kvw';
const MAX_AGE = 60 * 60 * 24 * 90;
/** Hvor lenge før utløp innloggingen fornyes. */
const SKEW = 60;

const html = (body: string, status = 200, extra: Record<string, string> = {}): Response =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', ...extra },
  });

function originOf(req: Request): string {
  const url = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host;
  const proto = req.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return `${proto.split(',')[0]}://${host.split(',')[0]}`;
}

export async function handle(req: Request, deps: Deps = defaultDeps()): Promise<Response> {
  const url = new URL(req.url);
  // Vercel sender alt til samme funksjon og legger den opprinnelige adressen i `p`.
  const forwarded = url.searchParams.get('p');
  const path = (forwarded ?? url.pathname).replace(/\/+$/, '') || '/';
  const origin = originOf(req);
  const secure = origin.startsWith('https://');
  const incoming = parseState(verify(parseCookies(req.headers.get('cookie'))[COOKIE], deps.secret));
  const ctx = new Ctx(req, origin, secure, deps, incoming);
  try {
    if (req.method === 'GET' || req.method === 'HEAD') return await ctx.get(path);
    if (req.method === 'POST') return await ctx.post(path);
    return html(messagePage(origin, 'Ikke støttet', 'Det går ikke an å gjøre dette her.'), 405);
  } catch (e) {
    console.error('Kviss:', e);
    return html(messagePage(origin, 'Noe gikk galt', 'Prøv igjen om litt.', { href: '/', label: 'Til forsiden' }), 500);
  }
}

class Ctx {
  private readonly req: Request;
  private readonly origin: string;
  private readonly secure: boolean;
  private readonly deps: Deps;
  private state: State;

  constructor(req: Request, origin: string, secure: boolean, deps: Deps, state: State) {
    this.req = req;
    this.origin = origin;
    this.secure = secure;
    this.deps = deps;
    this.state = state;
  }

  private cookie(): string {
    return serializeCookie(COOKIE, sign(stateToJson(this.state), this.deps.secret), { secure: this.secure, maxAge: MAX_AGE });
  }

  private page(body: string, status = 200): Response {
    const res = html(body, status);
    res.headers.append('Set-Cookie', this.cookie());
    return res;
  }

  private redirect(to: string): Response {
    const res = new Response(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store' } });
    res.headers.append('Set-Cookie', this.cookie());
    return res;
  }

  private json(body: unknown, status = 200): Response {
    const res = new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
    res.headers.append('Set-Cookie', this.cookie());
    return res;
  }

  private validTokens(): Tokens | null {
    const s = this.state.s;
    return s && s.expires - SKEW > this.deps.now() / 1000 ? s : null;
  }

  private async tokens(create: boolean): Promise<Tokens | null> {
    const valid = this.validTokens();
    if (valid) return valid;
    if (this.state.s) {
      const fresh = await this.deps.backend.refresh(this.state.s.refresh);
      if (fresh) {
        this.state.s = fresh;
        return fresh;
      }
      this.state.s = null;
    }
    if (!create) return null;
    const created = await this.deps.backend.signUp();
    this.state.s = created;
    return created;
  }

  /** Dagens runde. En ny dag nullstiller svarene. */
  private async loadToday(): Promise<Today | null> {
    const today = await this.deps.backend.today(await this.tokens(false));
    if (!today || today.questions.length === 0) return null;
    if (this.state.d !== today.day) {
      this.state = { ...emptyState(), s: this.state.s, d: today.day };
    }
    return today;
  }

  private answered(): number {
    return this.state.a.length;
  }

  private unavailable(): Response {
    return this.page(messagePage(this.origin, 'Fikk ikke tak i dagens kviss', 'Prøv igjen om litt.', { href: '/', label: 'Til forsiden' }), 503);
  }

  // --- GET -----------------------------------------------------------------

  async get(path: string): Promise<Response> {
    if (path === '/health') return new Response('ok');
    const today = await this.loadToday();
    if (!today) return this.unavailable();
    const count = today.questions.length;
    // Levert fra denne nettleseren før (kapselen kan ha mistet svarene): resultatet.
    if (today.mine && this.answered() < count && (path === '/' || path === '/spill')) return this.redirect('/resultat');

    if (path === '/') {
      if (this.answered() >= count) return this.redirect('/resultat');
      return this.page(introPage({ origin: this.origin, today, answered: this.answered() }));
    }
    if (path === '/spill') return this.redirect(this.answered() >= count ? '/resultat' : `/sporsmal/${this.answered() + 1}`);
    if (path === '/resultat') return this.result(today);
    const m = /^\/sporsmal\/(\d{1,2})$/.exec(path);
    if (m) {
      const n = Number(m[1]);
      if (n < 1 || n > count) return this.redirect('/spill');
      const ctx = { origin: this.origin, questions: today.questions, answers: this.state.a, n };
      if (n <= this.answered()) return this.page(revealPage(ctx));
      if (n !== this.answered() + 1) return this.redirect('/spill');
      if (this.state.t == null) this.state.t = this.deps.now();
      if (this.state.st && this.state.st.n !== n) this.state.st = null;
      return this.page(questionPage(ctx));
    }
    return this.page(messagePage(this.origin, 'Fant ikke siden', 'Adressen finnes ikke.', { href: '/', label: 'Til forsiden' }), 404);
  }

  private async result(today: Today): Promise<Response> {
    const count = today.questions.length;
    const max = today.maxPoints;
    if (this.answered() < count) {
      if (today.mine) {
        return this.page(resultPage({ origin: this.origin, day: today.day, total: today.mine.total, max, rounds: today.mine.rounds, board: null }));
      }
      return this.redirect('/spill');
    }
    const rounds = this.state.a.map((a, i) => scoreAnswer(today.questions[i]!, a));
    const total = rounds.reduce((s, r) => s + r.points, 0);
    // Levering: kviss_submit gjør ingenting andre gang, men gir topplista tilbake.
    const tokens = await this.tokens(true);
    const board = tokens ? await this.deps.backend.submit(today.day, this.state.a, Math.round(this.state.sec) || null, tokens) : null;
    if (board) this.state.sub = true;
    return this.page(
      resultPage({ origin: this.origin, day: today.day, total: board?.total ?? total, max, rounds: board?.rounds.length ? board.rounds : rounds, board }),
    );
  }

  // --- POST ----------------------------------------------------------------

  async post(path: string): Promise<Response> {
    if (path === '/prov') return this.preview();
    if (path === '/prov/steg') return this.previewStep();
    const today = await this.loadToday();
    if (!today) return this.unavailable();
    const st = /^\/sporsmal\/(\d{1,2})\/steg$/.exec(path);
    if (st) return this.step(today, Number(st[1]));
    const m = /^\/sporsmal\/(\d{1,2})$/.exec(path);
    if (!m) return this.redirect('/');
    const n = Number(m[1]);
    // Bare det neste spørsmålet kan besvares, og bare én gang.
    if (n !== this.answered() + 1 || n > today.questions.length) return this.redirect('/spill');
    const q = today.questions[n - 1]!;
    const answer = await this.readAnswer(q, n);
    if (answer === undefined) return this.redirect(`/sporsmal/${n}`);
    this.state.a = [...this.state.a, answer];
    this.state.st = null;
    if (this.state.t != null) this.state.sec += Math.min(300, Math.max(0, (this.deps.now() - this.state.t) / 1000));
    this.state.t = null;
    return this.redirect(`/sporsmal/${n}`);
  }

  /**
   * Svaret i skjemaet: JSON i visningsposisjoner, eller `null` (tiden gikk ut).
   * `undefined` = ugyldig, vis spørsmålet igjen. «Mer eller mindre» bruker
   * valgene som er tatt stegvis.
   */
  private async readAnswer(q: Q, n: number | null): Promise<A | null | undefined> {
    const form = await this.req.formData().catch(() => null);
    const raw = form?.get('answer');
    if (typeof raw !== 'string') return undefined;
    if (q.kind === 'mer_mindre') {
      const picks = n == null ? parsePicks(form?.get('picks')) : this.state.st?.n === n ? this.state.st.picks : [];
      return picks.length ? { higher: picks } : null;
    }
    if (raw === 'null') return null;
    try {
      return toCanonical(q, JSON.parse(raw)) ?? undefined;
    } catch {
      return undefined;
    }
  }

  /** «Mer eller mindre»: ett valg om gangen, låst i kapselen. */
  private async step(today: Today, n: number): Promise<Response> {
    const q = today.questions[n - 1];
    if (!q || q.kind !== 'mer_mindre' || n !== this.answered() + 1) return this.json({ error: 'not-now' }, 409);
    const body = (await this.req.json().catch(() => null)) as { higher?: unknown } | null;
    if (typeof body?.higher !== 'boolean') return this.json({ error: 'bad' }, 400);
    const picks = this.state.st?.n === n ? this.state.st.picks : [];
    const items = Array.isArray(q.items) ? q.items.length : 0;
    if (picks.length >= items - 1) return this.json({ error: 'done' }, 409);
    const next = [...picks, body.higher];
    this.state.st = { n, picks: next };
    return this.json(stepResult(q, next));
  }

  // --- forhåndsvisningen fra admin ----------------------------------------

  private previewHeaders(res: Response): Response {
    res.headers.set('Content-Security-Policy', `frame-ancestors ${this.deps.previewAncestors ?? "'self' http://localhost:* http://127.0.0.1:*"}`);
    return res;
  }

  private async previewQuestion(form: FormData | null): Promise<{ q: Q; raw: string } | null> {
    const raw = form?.get('q');
    if (typeof raw !== 'string') return null;
    try {
      const q = JSON.parse(raw) as unknown;
      return q && typeof q === 'object' && typeof (q as Q).kind === 'string' ? { q: q as Q, raw } : null;
    } catch {
      return null;
    }
  }

  private async preview(): Promise<Response> {
    const form = await this.req.clone().formData().catch(() => null);
    const p = await this.previewQuestion(form);
    if (!p) return this.previewHeaders(html(messagePage(this.origin, 'Ingen forhåndsvisning', 'Spørsmålet mangler eller er ugyldig.'), 400));
    const base = { origin: this.origin, questions: [p.q], answers: [] as (A | null)[], n: 1, preview: { q: p.raw } };
    if (form?.get('steg') !== 'svar') return this.previewHeaders(html(questionPage(base)));
    const answer = await this.readAnswer(p.q, null);
    return this.previewHeaders(html(revealPage({ ...base, answers: [answer ?? null] })));
  }

  private async previewStep(): Promise<Response> {
    const body = (await this.req.json().catch(() => null)) as { q?: unknown; picks?: unknown } | null;
    let q: Q | null = null;
    try {
      q = typeof body?.q === 'string' ? (JSON.parse(body.q) as Q) : null;
    } catch {
      q = null;
    }
    const picks = parsePicks(JSON.stringify(body?.picks ?? null));
    const r = q ? stepResult(q, picks) : null;
    return r ? this.json(r) : this.json({ error: 'bad' }, 400);
  }
}

function parsePicks(v: unknown): boolean[] {
  try {
    const j = typeof v === 'string' ? (JSON.parse(v) as unknown) : null;
    return Array.isArray(j) && j.every((x) => typeof x === 'boolean') ? j.slice(0, 10) : [];
  } catch {
    return [];
  }
}

function defaultDeps(): Deps {
  const secret = process.env.COOKIE_SECRET;
  if (!secret && (process.env.VERCEL || process.env.NODE_ENV === 'production')) {
    throw new Error('COOKIE_SECRET mangler. Sett den i miljøet (en lang, tilfeldig streng).');
  }
  return {
    backend: supabase,
    secret: secret ?? 'lokal-utvikling-ikke-til-produksjon',
    now: () => Date.now(),
    previewAncestors: process.env.PREVIEW_ANCESTORS,
  };
}

export { emptyState };
