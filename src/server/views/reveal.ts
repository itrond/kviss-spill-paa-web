// Fasiten for hver type: hva som var riktig, og hva spilleren svarte.

import { formatNumber, type Image, orderOf, valueText } from '../../shared/play.ts';
import { type A, kmBetween, type Q } from '../../shared/score.ts';
import { html, type Raw } from '../html.ts';

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str) : []);
const recs = (v: unknown): Q[] => (Array.isArray(v) ? v.filter((x): x is Q => !!x && typeof x === 'object') : []);
const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v));
const LETTERS = 'ABCDEFGH';

function image(i: unknown, cls = ''): Raw | null {
  const o = i && typeof i === 'object' ? (i as Image) : null;
  if (!o?.url) return null;
  return html`<figure class="img ${cls}"><img src="${o.url}" alt="" loading="lazy">${o.credit ? html`<figcaption>${o.credit}${o.license ? ` · ${o.license}` : ''}</figcaption>` : null}</figure>`;
}

/** En rad i en liste: riktig (grønn), mitt feil valg (rød) eller nøytral. */
function row(text: string | Raw, state: 'ok' | 'bad' | 'dim' | '', extra: string | Raw | null = null, letter?: string): Raw {
  const mark = state === 'ok' ? '✓' : state === 'bad' ? '✗' : '';
  return html`<div class="row ${state}">${letter ? html`<span class="letter">${letter}</span>` : null}<span class="row-text">${text}</span>${extra ? html`<span class="row-extra">${extra}</span>` : null}${mark ? html`<span class="mark">${mark}</span>` : null}</div>`;
}

const note = (text: string | Raw): Raw => html`<div class="note">${text}</div>`;

function choiceRows(q: Q, a: A | null, options: string[]): Raw {
  const correct = num(q.correct);
  const chosen = a?.choice != null ? num(a.choice) : null;
  return html`<div class="rows">${orderOf(q).map((i, pos) =>
    row(options[i] ?? '', i === correct ? 'ok' : i === chosen ? 'bad' : 'dim', null, LETTERS[pos]),
  )}</div>`;
}

export function revealBody(q: Q, a: A | null): Raw {
  switch (q.kind) {
    case 'flervalg':
    case 'skiller_seg_ut':
      return html`${choiceRows(q, a, strs(q.options))}${q.kind === 'skiller_seg_ut' && q.reason ? note(str(q.reason)) : null}`;
    case 'emoji':
      return html`<div class="emoji-stage small">${str(q.emoji)}</div>${choiceRows(q, a, strs(q.options))}`;
    case 'ledetrader': {
      const used = a?.clues != null ? num(a.clues) : 3;
      return html`<ol class="clues">${strs(q.clues).map((c, i) => html`<li class="${i < used ? 'used' : ''}">${c}</li>`)}</ol>
        ${a ? note(`Du brukte ${used} ${used === 1 ? 'ledetråd' : 'ledetråder'}.`) : null}
        ${choiceRows(q, a, strs(q.options))}`;
    }
    case 'zoom': {
      const used = a?.zoom != null ? num(a.zoom) : 3;
      return html`${image(q.image)}${a ? note(`Du svarte på zoomnivå ${used} av 3.`) : null}${choiceRows(q, a, strs(q.options))}`;
    }
    case 'bildevalg': {
      const opts = recs(q.options);
      const correct = num(q.correct);
      const chosen = a?.choice != null ? num(a.choice) : null;
      return html`<div class="image-grid">${orderOf(q).map((i, pos) => {
        const o = opts[i]!;
        const st = i === correct ? 'ok' : i === chosen ? 'bad' : 'dim';
        return html`<div class="image-choice ${st}"><span class="letter">${LETTERS[pos]}</span>${image(o.image)}<div class="caption">${str(o.text)}</div></div>`;
      })}</div>`;
    }
    case 'sant_usant': {
      const correct = q.correct === true;
      const given = typeof a?.value === 'boolean' ? a.value : null;
      return html`<div class="rows">${[true, false].map((v) =>
        row(v ? 'Sant' : 'Usant', v === correct ? 'ok' : v === given ? 'bad' : 'dim'),
      )}</div>${q.explanation ? note(str(q.explanation)) : null}`;
    }
    case 'flere_riktige': {
      const options = strs(q.options);
      const correct = new Set(Array.isArray(q.correct) ? q.correct.map(num) : []);
      const chosen = new Set(Array.isArray(a?.choices) ? (a.choices as unknown[]).map(num) : []);
      return html`<div class="rows">${orderOf(q).map((i, pos) => {
        const c = correct.has(i);
        const mine = chosen.has(i);
        const st = c ? 'ok' : mine ? 'bad' : 'dim';
        return row(options[i] ?? '', st, c && !mine ? 'du tok den ikke' : mine && c ? 'du tok den' : null, LETTERS[pos]);
      })}</div>`;
    }
    case 'tall':
    case 'aarstall':
    case 'fotoaar': {
      const unit = q.unit ? ` ${str(q.unit)}` : '';
      const fmt = (v: number) => (q.kind === 'tall' ? formatNumber(v) : String(v)) + unit;
      const answer = num(q.answer);
      const given = typeof a?.value === 'number' ? a.value : null;
      return html`${q.kind === 'fotoaar' ? image(q.image) : null}
        <div class="number-reveal">
          <div><span>Fasit</span><b class="ok">${fmt(answer)}</b></div>
          ${given != null ? html`<div><span>Du svarte</span><b>${fmt(given)}</b></div><div><span>Bom</span><b>${fmt(Math.abs(given - answer))}</b></div>` : null}
        </div>`;
    }
    case 'skriv': {
      const answers = strs(q.answers);
      const given = typeof a?.text === 'string' ? a.text : null;
      return html`<div class="number-reveal">
          <div><span>Fasit</span><b class="ok">${answers[0] ?? ''}</b></div>
          ${given != null ? html`<div><span>Du skrev</span><b>${given}</b></div>` : null}
        </div>
        ${answers.length > 1 ? note(`Godtas også: ${answers.slice(1).join(', ')}`) : null}`;
    }
    case 'rekkefolge': {
      const items = recs(q.items);
      const order = Array.isArray(a?.order) ? (a.order as unknown[]).map(num) : null;
      return html`<div class="order-label">↑ ${str(q.topLabel)}</div>
        <div class="rows">${items.map((it, i) => {
          const pos = order ? order.indexOf(i) : -1;
          return row(html`<b class="rank">${i + 1}</b> ${str(it.text)}`, order ? (pos === i ? 'ok' : 'bad') : '', order ? `du: ${pos + 1}.` : null);
        })}</div>
        <div class="order-label">↓ ${str(q.bottomLabel)}</div>`;
    }
    case 'par': {
      const pairs = recs(q.pairs);
      const match = Array.isArray(a?.match) ? (a.match as unknown[]) : [];
      return html`<div class="rows">${pairs.map((p, i) => {
        const m = match[i];
        const ok = typeof m === 'number' && m === i;
        const wrong = typeof m === 'number' && !ok ? str(pairs[m]?.right) : null;
        return row(html`${str(p.left)} <span class="arrow">→</span> <b>${str(p.right)}</b>`, a ? (ok ? 'ok' : 'bad') : '', wrong ? `du: ${wrong}` : null);
      })}</div>`;
    }
    case 'bildepar': {
      const items = recs(q.items);
      const match = Array.isArray(a?.match) ? (a.match as unknown[]) : [];
      return html`<div class="image-grid">${items.map((it, i) => {
        const m = match[i];
        const ok = typeof m === 'number' && m === i;
        return html`<div class="image-choice ${a ? (ok ? 'ok' : 'bad') : ''}">${image(it.image)}<div class="caption">${str(it.text)}${!ok && typeof m === 'number' ? html`<small>du: ${str(items[m]?.text)}</small>` : null}</div></div>`;
      })}</div>`;
    }
    case 'kategori': {
      const groups = strs(q.groups);
      const items = recs(q.items);
      const given = Array.isArray(a?.groups) ? (a.groups as unknown[]) : [];
      return html`<div class="cat-reveal">${groups.map((g, gi) => html`<div class="cat-col"><h3>${g}</h3>${items
        .map((it, i) => ({ it, i }))
        .filter(({ it }) => num(it.group) === gi)
        .map(({ it, i }) => row(str(it.text), a ? (given[i] === gi ? 'ok' : 'bad') : ''))}</div>`)}</div>`;
    }
    case 'lynrunde': {
      const st = recs(q.statements);
      const values = Array.isArray(a?.values) ? (a.values as unknown[]) : [];
      return html`<div class="rows">${st.map((s, i) => {
        const v = values[i];
        const answered = typeof v === 'boolean';
        return row(str(s.text), !a ? '' : answered && v === s.correct ? 'ok' : 'bad', s.correct ? 'Sant' : 'Usant');
      })}</div>`;
    }
    case 'tidsakse': {
      const anchor = (q.anchor ?? {}) as Q;
      const ay = num(anchor.year);
      const items = recs(q.items);
      const sides = Array.isArray(a?.sides) ? (a.sides as unknown[]) : [];
      const all = [...items.map((it, i) => ({ text: str(it.text), year: num(it.year), i })), { text: str(anchor.text), year: ay, i: -1 }].sort((x, y) => x.year - y.year);
      return html`<div class="timeline">${all.map((e) => {
        if (e.i < 0) return html`<div class="tl anchor"><b>${e.year}</b> ${e.text}</div>`;
        const ok = sides[e.i] === Math.sign(e.year - ay);
        return html`<div class="tl ${a ? (ok ? 'ok' : 'bad') : ''}"><b>${e.year}</b> ${e.text}<span class="mark">${a ? (ok ? '✓' : '✗') : ''}</span></div>`;
      })}</div>`;
    }
    case 'mer_mindre': {
      const items = recs(q.items);
      const higher = Array.isArray(a?.higher) ? (a.higher as unknown[]) : [];
      return html`<div class="rows">${items.map((it, k) => {
        if (k === 0) return row(str(it.text), '', valueText(q, it));
        const up = num(it.value) > num(items[k - 1]!.value);
        const h = higher[k - 1];
        return row(str(it.text), !a ? '' : typeof h === 'boolean' && h === up ? 'ok' : 'bad', valueText(q, it));
      })}</div>`;
    }
    case 'kart': {
      const lat = num(q.lat);
      const lon = num(q.lon);
      const given = typeof a?.lat === 'number' && typeof a?.lon === 'number' ? { lat: a.lat, lon: a.lon } : null;
      const km = given ? Math.round(kmBetween(lat, lon, given.lat, given.lon)) : null;
      return html`${image(q.image)}
        <div id="map-reveal" class="map" data-reveal="${JSON.stringify({ lat, lon, given })}"></div>
        ${note(km == null ? `${str(q.place)} ligger her.` : km <= 10 ? `Rett på! Du traff ${str(q.place)}.` : `Du var ${formatNumber(km)} km unna ${str(q.place)}.`)}`;
    }
  }
  return html``;
}
