// Det nettleseren får se av et spørsmål, og hvordan svaret oversettes tilbake.
//
// Fasiten forlater ikke serveren før spilleren har svart. I flere typer
// avslører rekkefølgen svaret (rekkefølge, par, bildepar) eller teksten gjør
// det (bildevalg), så nettleseren får alt i en stokket rekkefølge og svarer
// med posisjonene den ser. `toCanonical` gjør svaret om til samme format som
// appen sender, og det er det som poengregnes og leveres.

import type { A, Q } from './score.ts';

export const KINDS = [
  'flervalg', 'sant_usant', 'flere_riktige', 'tall', 'aarstall', 'rekkefolge',
  'par', 'skiller_seg_ut', 'ledetrader', 'skriv', 'kategori', 'emoji', 'lynrunde',
  'zoom', 'tidsakse', 'kart', 'bildepar', 'mer_mindre', 'fotoaar', 'bildevalg',
] as const;
export type Kind = (typeof KINDS)[number];

/** Spørsmålstyper med valg blant `options` (nettleseren ser dem stokket). */
const CHOICE_KINDS = new Set(['flervalg', 'skiller_seg_ut', 'emoji', 'ledetrader', 'zoom', 'bildevalg']);

export interface Image {
  url: string;
  credit: string;
  license: string;
  source: string;
  width?: number;
  height?: number;
}

/** Det som sendes til nettleseren (`data-play`). */
export interface Play {
  kind: Kind;
  prompt: string;
  category: string;
  /** Flervalg o.l.: tekstene i visningsrekkefølge. */
  options?: string[];
  /** Bildevalg: bildene i visningsrekkefølge (uten navnene). */
  images?: Image[];
  emoji?: string;
  clues?: string[];
  image?: Image;
  focus?: [number, number];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  caption?: string;
  /** Glidebryteren starter her. */
  start?: number;
  hint?: string;
  /** Rekkefølge: tekstene stokket. Kategori/tidsakse/mer_mindre: i spillrekkefølge. */
  items?: { text: string; image?: Image }[];
  topLabel?: string;
  bottomLabel?: string;
  /** Par: venstresiden i rekkefølge, høyresiden stokket. Bildepar: navnene stokket. */
  lefts?: string[];
  rights?: string[];
  groups?: string[];
  statements?: string[];
  seconds?: number;
  anchor?: { text: string; label?: string; year: number; image?: Image };
  higherLabel?: string;
  lowerLabel?: string;
  /** Mer eller mindre: verdien til det første kortet (resten kommer stegvis). */
  firstValue?: string;
}

// --- stokking ---------------------------------------------------------------

/** FNV-1a, som `_seed` i appen. */
function seed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** Fast stokking per spørsmål: `perm[pos]` = indeksen i spørsmålet. */
export function permutation(id: string, salt: string, n: number): number[] {
  let x = seed(`${id}:${salt}`) || 1;
  const rnd = () => {
    // mulberry32
    x = (x + 0x6d2b79f5) >>> 0;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  // Rekkefølge og par skal aldri vises ferdig løst.
  if (n > 1 && p.every((v, i) => v === i)) p.push(p.shift()!);
  return p;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str) : []);
const recs = (v: unknown): Q[] => (Array.isArray(v) ? v.filter((x): x is Q => !!x && typeof x === 'object') : []);
const n = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const img = (v: unknown): Image | undefined => {
  const o = v && typeof v === 'object' ? (v as Q) : null;
  if (!o || typeof o.url !== 'string') return undefined;
  return {
    url: o.url,
    credit: str(o.credit),
    license: str(o.license),
    source: str(o.source),
    ...(typeof o.width === 'number' && typeof o.height === 'number' ? { width: o.width, height: o.height } : {}),
  };
};

export const idOf = (q: Q): string => str(q.id) || str(q.prompt);

/** Rekkefølgen svarene vises i: posisjon → indeks i spørsmålet. */
export function orderOf(q: Q): number[] {
  const id = idOf(q);
  switch (q.kind) {
    case 'rekkefolge':
      return permutation(id, 'items', recs(q.items).length);
    case 'par':
      return permutation(id, 'rights', recs(q.pairs).length);
    case 'bildepar':
      return permutation(id, 'names', recs(q.items).length);
    case 'flere_riktige':
      return permutation(id, 'options', strs(q.options).length);
    case 'bildevalg':
      return permutation(id, 'options', recs(q.options).length);
    default:
      return CHOICE_KINDS.has(str(q.kind)) ? permutation(id, 'options', strs(q.options).length) : [];
  }
}

/** Glidebryterens skritt: `step`, ellers 1 (som appen). */
export function stepOf(q: Q): number {
  return typeof q.step === 'number' && q.step > 0 ? q.step : 1;
}

export const snap = (v: number, min: number, step: number): number => {
  const s = Math.round((v - min) / step) * step + min;
  return Number(s.toFixed(6));
};

/** Det nettleseren trenger for å vise spørsmålet — uten fasiten. */
export function toPlay(q: Q): Play {
  const kind = str(q.kind) as Kind;
  const base: Play = { kind, prompt: str(q.prompt), category: str(q.category) };
  const order = orderOf(q);
  switch (kind) {
    case 'flervalg':
    case 'skiller_seg_ut':
    case 'emoji': {
      const o = strs(q.options);
      return { ...base, options: order.map((i) => o[i]!), ...(kind === 'emoji' ? { emoji: str(q.emoji) } : {}) };
    }
    case 'ledetrader': {
      const o = strs(q.options);
      return { ...base, options: order.map((i) => o[i]!), clues: strs(q.clues) };
    }
    case 'zoom': {
      const o = strs(q.options);
      const f = Array.isArray(q.focus) && q.focus.length === 2 ? [n(q.focus[0], 0.5), n(q.focus[1], 0.5)] : [0.5, 0.5];
      return { ...base, options: order.map((i) => o[i]!), image: img(q.image), focus: f as [number, number] };
    }
    case 'bildevalg': {
      const o = recs(q.options);
      return { ...base, images: order.map((i) => img(o[i]!.image)!).filter(Boolean) };
    }
    case 'sant_usant':
      return base;
    case 'flere_riktige': {
      const o = strs(q.options);
      return { ...base, options: order.map((i) => o[i]!) };
    }
    case 'tall':
    case 'aarstall':
    case 'fotoaar': {
      const min = n(q.min);
      const max = n(q.max);
      const step = stepOf(q);
      return {
        ...base,
        min,
        max,
        step,
        start: snap((min + max) / 2, min, step),
        ...(q.unit ? { unit: str(q.unit) } : {}),
        ...(q.caption ? { caption: str(q.caption) } : {}),
        ...(kind === 'fotoaar' ? { image: img(q.image) } : {}),
      };
    }
    case 'skriv':
      return { ...base, ...(q.hint ? { hint: str(q.hint) } : {}) };
    case 'rekkefolge': {
      const items = recs(q.items);
      return { ...base, items: order.map((i) => ({ text: str(items[i]!.text) })), topLabel: str(q.topLabel), bottomLabel: str(q.bottomLabel) };
    }
    case 'par': {
      const pairs = recs(q.pairs);
      return { ...base, lefts: pairs.map((p) => str(p.left)), rights: order.map((i) => str(pairs[i]!.right)) };
    }
    case 'bildepar': {
      const items = recs(q.items);
      return {
        ...base,
        items: items.map((it) => ({ text: '', image: img(it.image) })),
        rights: order.map((i) => str(items[i]!.text)),
      };
    }
    case 'kategori':
      return { ...base, groups: strs(q.groups), items: recs(q.items).map((it) => ({ text: str(it.text) })) };
    case 'lynrunde':
      return { ...base, statements: recs(q.statements).map((s) => str(s.text)), seconds: n(q.seconds, 20) };
    case 'tidsakse': {
      const a = (q.anchor && typeof q.anchor === 'object' ? q.anchor : {}) as Q;
      return {
        ...base,
        anchor: { text: str(a.text), year: n(a.year), ...(a.label ? { label: str(a.label) } : {}), ...(img(a.image) ? { image: img(a.image) } : {}) },
        items: recs(q.items).map((it) => ({ text: str(it.text), ...(img(it.image) ? { image: img(it.image) } : {}) })),
      };
    }
    case 'mer_mindre': {
      const items = recs(q.items);
      return {
        ...base,
        items: items.map((it) => ({ text: str(it.text), ...(img(it.image) ? { image: img(it.image) } : {}) })),
        higherLabel: str(q.higherLabel) || 'Høyere',
        lowerLabel: str(q.lowerLabel) || 'Lavere',
        firstValue: items[0] ? valueText(q, items[0]) : '',
      };
    }
    case 'kart':
      return { ...base, image: img(q.image) };
  }
  return base;
}

/** Verdien til et kort i «Mer eller mindre», slik den vises. */
export function valueText(q: Q, item: Q): string {
  const v = n(item.value);
  const fmt = typeof q.valueFormat === 'string' ? q.valueFormat : null;
  if (fmt) return fmt.replace('{v}', String(v));
  return q.unit ? `${formatNumber(v)} ${str(q.unit)}` : formatNumber(v);
}

/** Som `formatNumber` i appen: mellomrom som tusenskille, komma som desimaltegn. */
export function formatNumber(v: number, decimals?: number): string {
  const d = decimals ?? (v === Math.round(v) ? 0 : v * 10 === Math.round(v * 10) ? 1 : 2);
  const s = Math.abs(v).toFixed(d);
  const [i, f] = s.split('.');
  const int = i!.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  const out = f ? `${int},${f}` : int;
  return v < 0 ? `−${out}` : out;
}

// --- svaret -----------------------------------------------------------------

const isInt = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < max;
const isPerm = (v: unknown, size: number): v is number[] =>
  Array.isArray(v) && v.length === size && new Set(v).size === size && v.every((x) => isInt(x, size));

/**
 * Svaret fra nettleseren (i visningsposisjoner) som det appen sender, eller
 * null om det ikke passer til spørsmålet. Mer eller mindre gis av stegene.
 */
export function toCanonical(q: Q, a: unknown): A | null {
  if (!a || typeof a !== 'object') return null;
  const x = a as Q;
  const order = orderOf(q);
  switch (q.kind) {
    case 'flervalg':
    case 'skiller_seg_ut':
    case 'emoji':
    case 'bildevalg':
      return isInt(x.choice, order.length) ? { choice: order[x.choice]! } : null;
    case 'ledetrader': {
      if (!isInt(x.choice, order.length)) return null;
      const clues = Number.isInteger(x.clues) ? Math.max(1, Math.min(3, x.clues as number)) : 3;
      return { choice: order[x.choice]!, clues };
    }
    case 'zoom': {
      if (!isInt(x.choice, order.length)) return null;
      const zoom = Number.isInteger(x.zoom) ? Math.max(1, Math.min(3, x.zoom as number)) : 3;
      return { choice: order[x.choice]!, zoom };
    }
    case 'sant_usant':
      return typeof x.value === 'boolean' ? { value: x.value } : null;
    case 'flere_riktige': {
      if (!Array.isArray(x.choices) || !x.choices.every((c) => isInt(c, order.length)) || new Set(x.choices).size !== x.choices.length) return null;
      return { choices: (x.choices as number[]).map((c) => order[c]!).sort((p, r) => p - r) };
    }
    case 'tall':
    case 'aarstall':
    case 'fotoaar': {
      if (typeof x.value !== 'number' || !Number.isFinite(x.value)) return null;
      const v = Math.max(n(q.min), Math.min(n(q.max), x.value));
      return { value: snap(v, n(q.min), stepOf(q)) };
    }
    case 'skriv':
      return typeof x.text === 'string' && x.text.trim() ? { text: x.text.trim().slice(0, 120) } : null;
    case 'rekkefolge':
      return isPerm(x.order, order.length) ? { order: (x.order as number[]).map((p) => order[p]!) } : null;
    case 'par':
    case 'bildepar': {
      const size = order.length;
      if (!Array.isArray(x.match) || x.match.length !== size || !x.match.every((m) => m === null || isInt(m, size))) return null;
      return { match: (x.match as (number | null)[]).map((m) => (m === null ? null : order[m]!)) };
    }
    case 'kategori': {
      const size = recs(q.items).length;
      if (!Array.isArray(x.groups) || x.groups.length !== size || !x.groups.every((g) => g === null || g === 0 || g === 1)) return null;
      return { groups: x.groups };
    }
    case 'lynrunde': {
      const size = recs(q.statements).length;
      if (!Array.isArray(x.values) || x.values.length > size || !x.values.every((v) => v === null || typeof v === 'boolean')) return null;
      return { values: x.values };
    }
    case 'tidsakse': {
      const size = recs(q.items).length;
      if (!Array.isArray(x.sides) || x.sides.length !== size || !x.sides.every((s) => s === -1 || s === 1 || s === null)) return null;
      return { sides: x.sides };
    }
    case 'kart': {
      const lat = x.lat;
      const lon = x.lon;
      if (typeof lat !== 'number' || typeof lon !== 'number' || lat < 50 || lat > 75 || lon < -5 || lon > 40) return null;
      return { lat: Number(lat.toFixed(5)), lon: Number(lon.toFixed(5)) };
    }
  }
  return null;
}

/** Mer eller mindre: et steg til (`higher` = spilleren tror neste er høyere). */
export function stepResult(q: Q, picks: boolean[]): { value: string; ok: boolean; done: boolean } | null {
  const items = recs(q.items);
  const k = picks.length - 1;
  if (k < 0 || k + 1 >= items.length) return null;
  const up = n(items[k + 1]!.value) > n(items[k]!.value);
  return { value: valueText(q, items[k + 1]!), ok: picks[k] === up, done: picks.length >= items.length - 1 };
}
