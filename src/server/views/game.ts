// Spørsmålssiden, fasiten og forsiden.

import { formatNumber, type Play, toPlay } from '../../shared/play.ts';
import { type A, type Q, type RoundScore, scoreAnswer } from '../../shared/score.ts';
import { html, jsonAttr, raw, type Raw } from '../html.ts';
import type { Today } from '../supabase.ts';
import { brand, page, storeButtons } from './layout.ts';
import { revealBody } from './reveal.ts';

export const KIND_LABELS: Record<string, string> = {
  flervalg: 'Flervalg',
  sant_usant: 'Sant eller usant',
  flere_riktige: 'Flere riktige',
  tall: 'Gjett tallet',
  aarstall: 'Tidslinja',
  rekkefolge: 'Rekkefølge',
  par: 'Finn parene',
  skiller_seg_ut: 'Hvem skiller seg ut?',
  ledetrader: 'Tre ledetråder',
  skriv: 'Skriv svaret',
  kategori: 'Sorter i to',
  emoji: 'Emoji-gåte',
  lynrunde: 'Lynrunde',
  zoom: 'Zoom',
  tidsakse: 'Før eller etter?',
  kart: 'Hvor i Norge?',
  bildepar: 'Hvem er hvem?',
  mer_mindre: 'Mer eller mindre',
  fotoaar: 'Når ble bildet tatt?',
  bildevalg: 'Velg riktig bilde',
};

const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];

export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const wd = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  return `${WEEKDAYS[wd]} ${d}. ${MONTHS[m! - 1]}`;
}

export interface GameCtx {
  origin: string;
  questions: Q[];
  answers: (A | null)[];
  n: number;
  /** Forhåndsvisning fra admin: spørsmålet (JSON) sendes med skjemaet til `/prov`. */
  preview?: { q: string } | null;
}

/** Ruter for spørsmålene: gjort (fargen etter poeng), nå, og de som kommer. */
function progress(ctx: GameCtx, current: number): Raw {
  const scores = ctx.answers.map((a, i) => scoreAnswer(ctx.questions[i]!, a));
  const total = scores.reduce((s, r) => s + r.points, 0);
  return html`<div class="progress">
    <div class="pills">${ctx.questions.map((_, i) => {
      const r = scores[i];
      const cls = r ? `pill ${r.tier}` : i + 1 === current ? 'pill now' : 'pill';
      return html`<span class="${cls}"></span>`;
    })}</div>
    <div class="score"><b>${total}</b> p</div>
  </div>`;
}

function topbar(ctx: GameCtx, n: number): Raw {
  return html`<header class="topbar">
    ${ctx.preview ? html`<span class="brand"><span class="dot"></span>PRØV</span>` : brand()}
    <span class="count">${ctx.preview ? 'Forhåndsvisning' : `${n} av ${ctx.questions.length}`}</span>
  </header>
  ${ctx.preview ? null : progress(ctx, n)}`;
}

function questionHead(q: Q | Play): Raw {
  return html`<div class="qhead">
    <div class="chips"><span class="chip kind">${KIND_LABELS[String(q.kind)] ?? q.kind}</span>${q.category ? html`<span class="chip">${q.category}</span>` : null}</div>
    <h1 class="prompt">${q.prompt}</h1>
  </div>`;
}

/**
 * Spørsmålet. Siden har topplinje og spørsmålstekst; selve oppgaven settes
 * opp av skriptet fra `data-play`, som sender svaret med skjemaet.
 */
export function questionPage(ctx: GameCtx): string {
  const q = ctx.questions[ctx.n - 1]!;
  const play = toPlay(q);
  const action = ctx.preview ? '/prov' : `/sporsmal/${ctx.n}`;
  const body = html`<main class="game">
    ${topbar(ctx, ctx.n)}
    ${questionHead(play)}
    <div id="play" data-play="${jsonAttr(play)}" data-step="${ctx.preview ? '/prov/steg' : `/sporsmal/${ctx.n}/steg`}">
      <div class="loading"><div class="spinner"></div></div>
      <noscript><div class="card">Dagens kviss trenger JavaScript i nettleseren.</div></noscript>
    </div>
    <form id="answer-form" method="post" action="${action}" hidden>
      <input type="hidden" name="answer" value="">
      ${ctx.preview ? html`<input type="hidden" name="steg" value="svar"><input type="hidden" name="q" value="${ctx.preview.q}">` : null}
    </form>
  </main>`;
  return page({
    title: ctx.preview ? 'Prøv spørsmålet – Kviss' : `${ctx.n} av ${ctx.questions.length} – Dagens kviss`,
    origin: ctx.origin,
    path: `/sporsmal/${ctx.n}`,
    body,
    enhance: true,
    noindex: true,
  });
}

/** Fasiten etter et svar: poengene, hva som var riktig og «Neste». */
export function revealPage(ctx: GameCtx): string {
  const q = ctx.questions[ctx.n - 1]!;
  const a = ctx.answers[ctx.n - 1] ?? null;
  const r = scoreAnswer(q, a);
  const last = ctx.n >= ctx.questions.length;
  const next = ctx.preview
    ? html`<form method="post" action="/prov"><input type="hidden" name="q" value="${ctx.preview.q}"><button class="btn secondary">Prøv igjen</button></form>`
    : html`<a class="btn" href="${last ? '/resultat' : `/sporsmal/${ctx.n + 1}`}">${last ? 'Se resultatet' : 'Neste spørsmål'} →</a>`;
  const body = html`<main class="game">
    ${topbar(ctx, ctx.n)}
    ${verdict(r, a)}
    ${questionHead(q)}
    ${revealBody(q, a)}
    ${q.fact ? html`<div class="fact"><b>Visste du?</b> ${String(q.fact)}</div>` : null}
    <div class="next">${next}</div>
  </main>`;
  return page({ title: 'Fasit – Dagens kviss', origin: ctx.origin, path: `/sporsmal/${ctx.n}`, body, enhance: q.kind === 'kart', noindex: true });
}

function verdict(r: RoundScore, a: A | null): Raw {
  const title = !a ? 'Tiden gikk ut' : r.tier === 'full' ? 'Riktig!' : r.tier === 'delvis' ? 'Nesten!' : 'Bom!';
  return html`<div class="verdict ${a ? r.tier : 'bom'}"><span class="v-title">${title}</span><span class="v-points">+${r.points}</span></div>`;
}

export interface IntroCtx {
  origin: string;
  today: Today;
  /** Spørsmålet man er på (0 = ikke startet). */
  answered: number;
}

/** Forsiden: dagens kviss, hvor mange som har spilt, og «Start». */
export function introPage(ctx: IntroCtx): string {
  const t = ctx.today;
  const count = t.questions.length;
  const started = ctx.answered > 0;
  const body = html`<main class="intro">
    <header class="topbar">${brand()}</header>
    <section class="hero">
      <p class="kicker">DAGENS KVISS · ${dayLabel(t.day).toUpperCase()}</p>
      <h1>Sju spørsmål.<br>Like for alle.</h1>
      <p class="lead">${count} oppgaver av ulike slag, fra lett til vanskelig. Hvert svar gir opptil 100 poeng – maks ${formatNumber(t.maxPoints)}.</p>
      <a class="btn big" href="/spill">${started ? `Fortsett på spørsmål ${ctx.answered + 1}` : 'Start dagens kviss'} →</a>
      <div class="stats">
        <div><b>${formatNumber(t.players)}</b><span>har spilt i dag</span></div>
        ${t.average != null ? html`<div><b>${t.average}</b><span>i snitt</span></div>` : null}
        ${t.best != null ? html`<div><b>${t.best}</b><span>beste</span></div>` : null}
      </div>
    </section>
    <section class="card promo">
      <h2>Mer i appen</h2>
      <p>Temaer og pakker, Arena mot venner, gjenger og toppliste. Kviss er gratis.</p>
      ${storeButtons()}
    </section>
  </main>`;
  return page({ title: 'Dagens kviss – spill i nettleseren', origin: ctx.origin, path: '/', body });
}

export const emptyRaw = raw('');
