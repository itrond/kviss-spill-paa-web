// Valg blant alternativer: flervalg, emoji, skiller seg ut, sant/usant,
// flere riktige, tre ledetråder, zoom og bildevalg.

import type { Play } from '../../shared/play.ts';
import { button, el, figure, LETTERS, vibrate } from '../dom.ts';
import type { Answer } from './types.ts';

function tiles(options: string[], onPick: (pos: number) => void): HTMLElement {
  return el(
    'div',
    { class: 'rows' },
    options.map((o, pos) =>
      el(
        'button',
        {
          type: 'button',
          class: 'row tile',
          onclick: (e: Event) => {
            vibrate();
            (e.currentTarget as HTMLElement).classList.add('picked');
            onPick(pos);
          },
        },
        el('span', { class: 'letter' }, LETTERS[pos]!),
        el('span', { class: 'row-text' }, o),
      ),
    ),
  );
}

export function choice(p: Play, answer: Answer): HTMLElement {
  return el(
    'div',
    {},
    p.kind === 'emoji' ? el('div', { class: 'emoji-stage' }, p.emoji ?? '') : null,
    tiles(p.options ?? [], (pos) => answer({ choice: pos })),
  );
}

export function trueFalse(_p: Play, answer: Answer): HTMLElement {
  return el(
    'div',
    { class: 'tf' },
    button('Sant', () => answer({ value: true }), 'tf-btn true'),
    button('Usant', () => answer({ value: false }), 'tf-btn false'),
  );
}

export function multi(p: Play, answer: Answer): HTMLElement {
  const chosen = new Set<number>();
  const go = button('Svar', () => answer({ choices: [...chosen] }), 'btn');
  go.disabled = true;
  const rows = el(
    'div',
    { class: 'rows' },
    (p.options ?? []).map((o, pos) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'row tile check',
          onclick: () => {
            vibrate();
            if (chosen.has(pos)) chosen.delete(pos);
            else chosen.add(pos);
            b.classList.toggle('on', chosen.has(pos));
            go.disabled = chosen.size === 0;
          },
        },
        el('span', { class: 'box' }),
        el('span', { class: 'row-text' }, o),
      );
      return b;
    }),
  );
  return el('div', {}, el('p', { class: 'hint' }, 'Velg alle som stemmer. Feil valg trekker fra.'), rows, el('div', { class: 'actions' }, go));
}

const CLUE_WORTH = [100, 60, 30];

export function clues(p: Play, answer: Answer): HTMLElement {
  const all = p.clues ?? [];
  let shown = 1;
  const list = el('ol', { class: 'clues' });
  const info = el('p', { class: 'hint strong' });
  const more = button('', () => {
    vibrate();
    shown = Math.min(all.length, shown + 1);
    render();
  }, 'btn secondary');
  const render = () => {
    list.replaceChildren(
      ...all.map((c, i) =>
        i < shown ? el('li', { class: 'used' }, c) : el('li', { class: 'locked' }, `Ledetråd ${i + 1} · da gir svaret ${CLUE_WORTH[i]} p`),
      ),
    );
    info.textContent = shown < all.length ? `Vet du svaret? Velg nå for ${CLUE_WORTH[shown - 1]} poeng.` : `Alle ledetrådene er åpne – svaret gir ${CLUE_WORTH[shown - 1]} poeng.`;
    more.textContent = `Vis ledetråd ${shown + 1}`;
    more.hidden = shown >= all.length;
  };
  render();
  return el('div', {}, list, el('div', { class: 'actions left' }, more), info, tiles(p.options ?? [], (pos) => answer({ choice: pos, clues: shown })));
}

const ZOOM_SCALES = [4.2, 2.1, 1];
const ZOOM_WORTH = [100, 70, 40];

export function zoom(p: Play, answer: Answer): HTMLElement {
  let level = 1;
  const [fx, fy] = p.focus ?? [0.5, 0.5];
  const img = el('img', { src: p.image?.url ?? '', alt: '' });
  const frame = el('div', { class: 'zoom-frame' }, img, el('span', { class: 'worth' }));
  const info = el('p', { class: 'hint' });
  const out = button('', () => {
    vibrate();
    level = Math.min(3, level + 1);
    render();
  }, 'btn secondary');
  const render = () => {
    const s = ZOOM_SCALES[level - 1]!;
    img.style.transformOrigin = `${fx * 100}% ${fy * 100}%`;
    img.style.transform = `scale(${s})`;
    (frame.querySelector('.worth') as HTMLElement).textContent = `${ZOOM_WORTH[level - 1]} p`;
    info.textContent = level < 3 ? `Riktig svar nå gir ${ZOOM_WORTH[level - 1]} poeng – eller zoom ut og se mer.` : `Hele bildet vises – riktig svar gir ${ZOOM_WORTH[2]} poeng.`;
    out.textContent = level < 3 ? `Zoom ut · riktig svar gir da ${ZOOM_WORTH[level]} p` : 'Hele bildet vises';
    out.disabled = level >= 3;
  };
  render();
  return el(
    'div',
    {},
    info,
    frame,
    p.image?.credit ? el('p', { class: 'credit' }, `${p.image.credit} · ${p.image.license}`) : null,
    el('div', { class: 'actions' }, out),
    tiles(p.options ?? [], (pos) => answer({ choice: pos, zoom: level })),
  );
}

export function imageChoice(p: Play, answer: Answer): HTMLElement {
  return el(
    'div',
    { class: 'image-grid' },
    (p.images ?? []).map((im, pos) =>
      el(
        'button',
        {
          type: 'button',
          class: 'image-choice tile',
          onclick: (e: Event) => {
            vibrate();
            (e.currentTarget as HTMLElement).classList.add('picked');
            answer({ choice: pos });
          },
        },
        el('span', { class: 'letter' }, LETTERS[pos]!),
        figure(im),
      ),
    ),
  );
}
