// Tall (glidebryter), skriv svaret, rekkefølge, par, bildepar, kategori,
// tidsakse, lynrunde og mer eller mindre.

import { formatNumber, type Play, snap } from '../../shared/play.ts';
import { button, el, figure, vibrate } from '../dom.ts';
import type { Answer, Step } from './types.ts';

export function number(p: Play, answer: Answer): HTMLElement {
  const min = p.min ?? 0;
  const max = p.max ?? 100;
  const step = p.step ?? 1;
  let value = p.start ?? snap((min + max) / 2, min, step);
  let touched = false;
  const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  const fmt = (v: number) => (p.kind === 'tall' ? formatNumber(v, decimals) : String(Math.round(v)));
  const big = el('div', { class: 'big-value' });
  const range = el('input', { type: 'range', min, max, step, value, class: 'range', 'aria-label': 'Svaret' }) as HTMLInputElement;
  const go = button('Svar', () => answer({ value }), 'btn');
  const hint = el('p', { class: 'hint center' }, 'Dra i bryteren');
  const set = (v: number) => {
    value = Math.max(min, Math.min(max, snap(v, min, step)));
    range.value = String(value);
    big.replaceChildren(el("b", {}, fmt(value)), ...(p.unit ? [el("span", {}, p.unit)] : []));
    go.disabled = !touched;
    hint.hidden = touched;
  };
  range.addEventListener('input', () => {
    touched = true;
    set(Number(range.value));
  });
  const nudge = (dir: number) => () => {
    touched = true;
    vibrate(5);
    set(value + dir * step);
  };
  set(value);
  return el(
    'div',
    { class: 'number' },
    p.image ? figure(p.image) : null,
    p.caption ? el('p', { class: 'hint center' }, p.caption) : null,
    big,
    range,
    el('div', { class: 'range-ends' }, el('span', {}, fmt(min)), el('span', { class: 'nudge' }, button('−', nudge(-1), 'round'), button('+', nudge(1), 'round')), el('span', {}, fmt(max))),
    el('div', { class: 'actions' }, go),
    hint,
  );
}

export function write(p: Play, answer: Answer): HTMLElement {
  const input = el('input', { type: 'text', class: 'text-input', placeholder: 'Skriv svaret', autocomplete: 'off', autocapitalize: 'sentences', maxlength: 120 }) as HTMLInputElement;
  const go = button('Svar', () => input.value.trim() && answer({ text: input.value.trim() }), 'btn');
  go.disabled = true;
  input.addEventListener('input', () => (go.disabled = !input.value.trim()));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && input.value.trim()) answer({ text: input.value.trim() });
  });
  setTimeout(() => input.focus(), 50);
  return el('div', {}, p.hint ? el('p', { class: 'hint' }, `Hint: ${p.hint}`) : null, input, el('p', { class: 'hint' }, 'Små skrivefeil er greit.'), el('div', { class: 'actions' }, go));
}

/** Rekkefølge: trykk i den rekkefølgen de skal stå, fra toppen. */
export function order(p: Play, answer: Answer): HTMLElement {
  const items = p.items ?? [];
  const placed: number[] = [];
  const slots = el('div', { class: 'rows' });
  const pool = el('div', { class: 'chips-pool' });
  const go = button('Svar', () => answer({ order: [...placed] }), 'btn');
  const info = el('p', { class: 'hint' });
  const render = () => {
    slots.replaceChildren(
      ...items.map((_, i) => {
        const pos = placed[i];
        return pos === undefined
          ? el('div', { class: `row slot ${i === placed.length ? 'next' : ''}` }, el('span', { class: 'letter' }, String(i + 1)), el('span', { class: 'row-text muted' }, '…'))
          : el(
              'button',
              {
                type: 'button',
                class: 'row slot filled',
                onclick: () => {
                  placed.splice(i, 1);
                  render();
                },
              },
              el('span', { class: 'letter' }, String(i + 1)),
              el('span', { class: 'row-text' }, items[pos]!.text),
              el('span', { class: 'mark' }, '×'),
            );
      }),
    );
    pool.replaceChildren(
      ...items.map((it, pos) =>
        el(
          'button',
          {
            type: 'button',
            class: `chip-btn ${placed.includes(pos) ? 'used' : ''}`,
            disabled: placed.includes(pos),
            onclick: () => {
              vibrate();
              placed.push(pos);
              render();
            },
          },
          it.text,
        ),
      ),
    );
    info.textContent = placed.length < items.length ? `Trykk på det som skal stå som nummer ${placed.length + 1}. Trykk på en rad for å ta den bort.` : 'Ferdig? Trykk på en rad for å endre.';
    go.disabled = placed.length < items.length;
  };
  render();
  return el(
    'div',
    {},
    el('div', { class: 'order-label' }, `↑ ${p.topLabel ?? ''}`),
    slots,
    el('div', { class: 'order-label' }, `↓ ${p.bottomLabel ?? ''}`),
    info,
    pool,
    el('div', { class: 'actions' }, go),
  );
}

/** Par og bildepar: for hver rad på venstre side, velg riktig navn. */
export function pairs(p: Play, answer: Answer): HTMLElement {
  const rights = p.rights ?? [];
  const lefts: (string | HTMLElement)[] = p.kind === 'bildepar' ? (p.items ?? []).map((it) => figure(it.image) ?? '') : (p.lefts ?? []);
  const match: (number | null)[] = lefts.map(() => null);
  let active = 0;
  const rows = el('div', { class: p.kind === 'bildepar' ? 'image-grid with-pool' : 'rows' });
  const pool = el('div', { class: `chips-pool ${p.kind === 'bildepar' ? 'two' : ''}` });
  const go = button('Svar', () => answer({ match: [...match] }), 'btn');
  const info = el('p', { class: 'hint' });
  const nextActive = () => {
    const i = match.findIndex((m) => m === null);
    active = i < 0 ? -1 : i;
  };
  const render = () => {
    rows.replaceChildren(
      ...lefts.map((l, i) =>
        el(
          'button',
          {
            type: 'button',
            class: `${p.kind === 'bildepar' ? 'image-choice' : 'row'} pair ${i === active ? 'active' : ''} ${match[i] !== null ? 'filled' : ''}`,
            onclick: () => {
              if (match[i] !== null) match[i] = null;
              active = i;
              render();
            },
          },
          typeof l === 'string' ? el('span', { class: 'row-text' }, l) : l,
          el('span', { class: 'pair-target' }, match[i] !== null ? rights[match[i]!]! : '?'),
        ),
      ),
    );
    pool.replaceChildren(
      ...rights.map((r, pos) => {
        const used = match.includes(pos);
        return el(
          'button',
          {
            type: 'button',
            class: `chip-btn ${used ? 'used' : ''}`,
            disabled: used || active < 0,
            onclick: () => {
              if (active < 0) return;
              vibrate();
              match[active] = pos;
              nextActive();
              render();
            },
          },
          r,
        );
      }),
    );
    go.disabled = match.some((m) => m === null);
    info.textContent = active >= 0 ? 'Velg navnet som hører til den markerte.' : 'Alle har fått et navn. Trykk på en for å bytte.';
  };
  render();
  return el('div', {}, rows, info, pool, el('div', { class: 'actions' }, go));
}

/** Sorter i to: hver ting i én av to grupper. */
export function category(p: Play, answer: Answer): HTMLElement {
  const groups = p.groups ?? ['A', 'B'];
  const items = p.items ?? [];
  const chosen: (number | null)[] = items.map(() => null);
  const go = button('Svar', () => answer({ groups: [...chosen] }), 'btn');
  go.disabled = true;
  const rows = items.map((it, i) => {
    const bs = groups.map((g, gi) =>
      el(
        'button',
        {
          type: 'button',
          class: 'seg',
          onclick: () => {
            vibrate();
            chosen[i] = gi;
            bs.forEach((b, k) => b.classList.toggle('on', k === gi));
            go.disabled = chosen.some((c) => c === null);
          },
        },
        g,
      ),
    );
    return el('div', { class: 'row cat' }, el('span', { class: 'row-text' }, it.text), el('span', { class: 'segs' }, bs));
  });
  return el('div', {}, el('div', { class: 'rows' }, rows), el('div', { class: 'actions' }, go));
}

/** Før eller etter? Hver hendelse før eller etter ankeret. */
export function timeline(p: Play, answer: Answer): HTMLElement {
  const a = p.anchor;
  const items = p.items ?? [];
  const sides: (number | null)[] = items.map(() => null);
  const go = button('Svar', () => answer({ sides: [...sides] }), 'btn');
  go.disabled = true;
  const rows = items.map((it, i) => {
    const bs = [-1, 1].map((side) =>
      el(
        'button',
        {
          type: 'button',
          class: 'seg',
          onclick: () => {
            vibrate();
            sides[i] = side;
            bs.forEach((b, k) => b.classList.toggle('on', [-1, 1][k] === side));
            go.disabled = sides.some((s) => s === null);
          },
        },
        side < 0 ? 'Før' : 'Etter',
      ),
    );
    return el('div', { class: 'row cat' }, it.image ? figure(it.image, 'thumb') : null, el('span', { class: 'row-text' }, it.text), el('span', { class: 'segs' }, bs));
  });
  return el(
    'div',
    {},
    a ? el('div', { class: 'anchor-card' }, a.image ? figure(a.image, 'thumb') : null, el('div', {}, el('b', { class: 'year' }, String(a.year)), el('div', {}, a.label ?? a.text))) : null,
    el('div', { class: 'rows' }, rows),
    el('div', { class: 'actions' }, go),
  );
}

/** Lynrunde: påstand for påstand, sant eller usant, mot klokka. */
export function lightning(p: Play, answer: Answer): HTMLElement {
  const st = p.statements ?? [];
  const seconds = p.seconds ?? 20;
  const values: (boolean | null)[] = [];
  const box = el('div', { class: 'lightning' });
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    answer(values.length ? { values: [...values] } : null);
  };
  const start = () => {
    const t0 = performance.now();
    const bar = el('div', { class: 'timebar' }, el('span', {}));
    const left = el('b', { class: 'time-left' });
    const card = el('div', { class: 'statement' });
    const count = el('p', { class: 'hint center' });
    const show = () => {
      const k = values.length;
      if (k >= st.length) return finish();
      card.textContent = st[k]!;
      count.textContent = `${k + 1} av ${st.length}`;
    };
    const pick = (v: boolean) => () => {
      if (done) return;
      vibrate();
      values.push(v);
      show();
    };
    box.replaceChildren(
      el('div', { class: 'lt-top' }, bar, left),
      count,
      card,
      el('div', { class: 'tf' }, button('Sant', pick(true), 'tf-btn true'), button('Usant', pick(false), 'tf-btn false')),
    );
    show();
    const tick = () => {
      if (done) return;
      const used = (performance.now() - t0) / 1000;
      const frac = Math.max(0, 1 - used / seconds);
      (bar.firstChild as HTMLElement).style.width = `${frac * 100}%`;
      bar.classList.toggle('low', frac < 0.3);
      left.textContent = `${Math.ceil(frac * seconds)} s`;
      if (frac <= 0) return finish();
      requestAnimationFrame(tick);
    };
    tick();
  };
  box.append(
    el('div', { class: 'card center' }, el('h2', {}, `${st.length} påstander · ${seconds} sekunder`), el('p', { class: 'hint center' }, 'Sant eller usant – så mange du rekker. Klokka starter når du trykker.'), button('Start', start, 'btn big')),
  );
  return box;
}

/** Mer eller mindre: er neste høyere eller lavere? Verdien kommer fra serveren. */
export function higherLower(p: Play, step: Step, done: () => void): HTMLElement {
  const items = p.items ?? [];
  const values: (string | null)[] = items.map((_, i) => (i === 0 ? (p.firstValue ?? '') : null));
  const results: boolean[] = [];
  let k = 0;
  let busy = false;
  const box = el('div', { class: 'hl' });
  const card = (i: number, hidden: boolean) =>
    el(
      'div',
      { class: 'hl-card' },
      items[i]?.image ? figure(items[i]!.image) : null,
      el('div', { class: 'hl-name' }, items[i]?.text ?? ''),
      el('div', { class: `hl-value ${hidden ? 'hidden' : ''}` }, hidden ? '?' : values[i] ?? ''),
    );
  const pick = (higher: boolean) => async () => {
    if (busy) return;
    busy = true;
    vibrate();
    const r = await step(higher).catch(() => null);
    if (!r) {
      busy = false;
      return;
    }
    values[k + 1] = r.value;
    results.push(r.ok);
    render(true);
    setTimeout(() => {
      if (r.done) return done();
      k++;
      busy = false;
      render(false);
    }, 1250);
  };
  const render = (showing: boolean) => {
    box.replaceChildren(
      el('div', { class: 'steps' }, items.slice(1).map((_, i) => el('span', { class: `step ${i < results.length ? (results[i] ? 'ok' : 'bad') : i === k ? 'now' : ''}` }))),
      el('div', { class: 'hl-pair' }, card(k, false), card(k + 1, !showing)),
      showing
        ? el('p', { class: `hl-verdict ${results[k] ? 'ok' : 'bad'}` }, results[k] ? 'Riktig!' : 'Feil')
        : el('div', { class: 'tf' }, button(`▲ ${p.higherLabel ?? 'Høyere'}`, pick(true), 'tf-btn true'), button(`▼ ${p.lowerLabel ?? 'Lavere'}`, pick(false), 'tf-btn false')),
    );
  };
  render(false);
  return box;
}
