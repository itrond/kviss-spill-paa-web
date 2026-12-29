// Hvert spørsmål i content/: nettleseren får ingen fasit, og det riktige
// svaret (i visningsposisjoner) gir 100 poeng etter `toCanonical`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { orderOf, toCanonical, toPlay } from '../src/shared/play.ts';
import { scoreAnswer } from '../src/shared/score.ts';

type Q = Record<string, any>;
const dir = new URL('../../kviss-backend/content/bank/', import.meta.url);
const all: Q[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => {
    const j = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    return (Array.isArray(j) ? j : j.questions ?? []) as Q[];
  });

/** Det riktige svaret slik nettleseren ville sendt det. */
function perfect(q: Q): Record<string, unknown> | null {
  const order = orderOf(q);
  const pos = (orig: number) => order.indexOf(orig);
  switch (q.kind) {
    case 'flervalg': case 'skiller_seg_ut': case 'emoji': case 'bildevalg':
      return { choice: pos(q.correct) };
    case 'ledetrader': return { choice: pos(q.correct), clues: 1 };
    case 'zoom': return { choice: pos(q.correct), zoom: 1 };
    case 'sant_usant': return { value: q.correct };
    case 'flere_riktige': return { choices: q.correct.map(pos) };
    case 'tall': case 'aarstall': case 'fotoaar': return { value: q.answer };
    case 'skriv': return { text: q.answers[0] };
    case 'rekkefolge': return { order: q.items.map((_: unknown, i: number) => pos(i)) };
    case 'par': return { match: q.pairs.map((_: unknown, i: number) => pos(i)) };
    case 'bildepar': return { match: q.items.map((_: unknown, i: number) => pos(i)) };
    case 'kategori': return { groups: q.items.map((it: Q) => it.group) };
    case 'lynrunde': return { values: q.statements.map((s: Q) => s.correct) };
    case 'tidsakse': return { sides: q.items.map((it: Q) => Math.sign(it.year - q.anchor.year)) };
    case 'kart': return { lat: q.lat, lon: q.lon };
  }
  return null;
}

/** Felter som avslører fasiten og aldri skal til nettleseren. */
const SECRET = ['correct', 'answer', 'answers', 'bull', 'fullMiss', 'reason', 'place', 'lat', 'lon', 'group', 'year', 'value', 'fact', 'right', 'explanation'];

function leaks(play: unknown, path = ''): string[] {
  if (!play || typeof play !== 'object') return [];
  return Object.entries(play as Q).flatMap(([k, v]) => {
    const here = `${path}.${k}`;
    // Ankeret i tidsaksen viser årstallet sitt (det er utgangspunktet).
    if (k === 'year' && path.endsWith('.anchor')) return [];
    return [...(SECRET.includes(k) ? [here] : []), ...leaks(v, here)];
  });
}

test(`banken har spørsmål (${all.length})`, () => assert.ok(all.length > 1000));

for (const kind of new Set(all.map((q) => q.kind))) {
  test(`${kind}: ingen fasit til nettleseren, riktig svar gir 100`, () => {
    for (const q of all.filter((x) => x.kind === kind)) {
      const play = toPlay(q);
      assert.deepEqual(leaks(play), [], q.id);
      if (q.kind === 'mer_mindre') continue; // stegvis, testes i flyten
      const a = toCanonical(q, perfect(q));
      assert.ok(a, `${q.id}: svaret ble ikke godtatt`);
      assert.equal(scoreAnswer(q, a).points, 100, `${q.id} ${JSON.stringify(a)}`);
    }
  });
}

test('rekkefølge og par vises aldri ferdig løst', () => {
  for (const q of all.filter((x) => x.kind === 'rekkefolge' || x.kind === 'par')) {
    const o = orderOf(q);
    assert.ok(o.some((v, i) => v !== i), q.id);
  }
});

test('ugyldige svar avvises', () => {
  const q = all.find((x) => x.kind === 'flervalg')!;
  assert.equal(toCanonical(q, { choice: 99 }), null);
  assert.equal(toCanonical(q, { choice: '1' }), null);
  const r = all.find((x) => x.kind === 'rekkefolge')!;
  assert.equal(toCanonical(r, { order: [0, 0, 1] }), null);
});
