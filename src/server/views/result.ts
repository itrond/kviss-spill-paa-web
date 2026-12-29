import { formatNumber } from '../../shared/play.ts';
import { html } from '../html.ts';
import type { Board } from '../supabase.ts';
import { dayLabel } from './game.ts';
import { brand, page, storeButtons } from './layout.ts';

const SQUARE: Record<string, string> = { full: '🟢', delvis: '🟡', bom: '🔴' };

/** Teksten som deles: «Dagens kviss 29.12: 540 av 700 🟢🟢🟡🔴🟢🟢🟡». */
export function shareText(day: string, total: number, max: number, rounds: { tier: string }[]): string {
  const [, m, d] = day.split('-').map(Number);
  return `Dagens kviss ${d}.${m}.: ${total} av ${max} ${rounds.map((r) => SQUARE[r.tier] ?? '⚪').join('')}`;
}

export interface ResultCtx {
  origin: string;
  day: string;
  total: number;
  max: number;
  rounds: { points: number; tier: string }[];
  board: Board | null;
}

export function resultPage(ctx: ResultCtx): string {
  const b = ctx.board;
  const text = shareText(ctx.day, ctx.total, ctx.max, ctx.rounds);
  const url = `${ctx.origin}/`;
  const body = html`<main class="result">
    <header class="topbar">${brand()}<span class="count">${dayLabel(ctx.day)}</span></header>
    <section class="hero">
      <p class="kicker">DAGENS KVISS</p>
      <div class="big-score"><b>${ctx.total}</b><span>av ${ctx.max}</span></div>
      <div class="squares">${ctx.rounds.map((r) => html`<span class="sq ${r.tier}" title="${r.points} p"></span>`)}</div>
      ${b && b.rank != null
        ? html`<p class="lead">Du er nr. <b>${formatNumber(b.rank)}</b> av ${formatNumber(b.players)} i dag${b.beatPct != null ? html` – bedre enn <b>${b.beatPct} %</b>` : null}.</p>`
        : html`<p class="lead">Resultatet ble ikke levert. Det teller ikke på topplista, men du ser hvordan du gjorde det.</p>`}
      <div class="share" data-share="${text}" data-url="${url}">
        <button class="btn" type="button" data-share-button>Del resultatet</button>
        <span class="copied" hidden>Kopiert!</span>
      </div>
    </section>
    <section class="card rounds">
      ${ctx.rounds.map((r, i) => html`<a class="round-row" href="/sporsmal/${i + 1}"><span>Spørsmål ${i + 1}</span><span class="pts ${r.tier}">${r.points} p</span></a>`)}
    </section>
    <section class="card promo">
      <h2>Spill mer i appen</h2>
      <p>Temaer og pakker, Arena live mot venner, gjenger og egen toppliste. Ny Dagens kviss hver morgen kl. 06.</p>
      ${storeButtons()}
    </section>
  </main>`;
  return page({ title: `${ctx.total} av ${ctx.max} – Dagens kviss`, origin: ctx.origin, path: '/resultat', body, enhance: true, noindex: true });
}

export function messagePage(origin: string, title: string, text: string, link?: { href: string; label: string }): string {
  const body = html`<main class="intro">
    <header class="topbar">${brand()}</header>
    <section class="hero"><h1>${title}</h1><p class="lead">${text}</p>${link ? html`<a class="btn" href="${link.href}">${link.label}</a>` : null}</section>
  </main>`;
  return page({ title: `${title} – Kviss`, origin, path: '/', body, noindex: true });
}
