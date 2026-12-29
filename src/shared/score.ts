// Poengreglene, speilet fra `_kviss_score` i kviss-backend og `scoring.dart`
// i appen. Endres de, endres alle tre: test/score.test.ts kjører de samme
// eksemplene (kviss-backend/content/scoring-cases.json, kopiert til test/).
//
// Nettet viser poengene med en gang; databasen regner på nytt ved
// innleveringen, og det er dens tall som står på topplista.

export type Q = Record<string, unknown>;
export type A = Record<string, unknown>;

export interface RoundScore {
  points: number;
  tier: 'full' | 'delvis' | 'bom';
}

export function scoreAnswer(q: Q, a: A | null | undefined): RoundScore {
  const points = Math.max(0, Math.min(100, pointsFor(q, a ?? null)));
  return { points, tier: points === 100 ? 'full' : points > 0 ? 'delvis' : 'bom' };
}

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v));
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Runder ,5 bort fra null, som numeric i Postgres og `round()` i Dart. */
const round = (v: number): number => Math.sign(v) * Math.round(Math.abs(v));
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const rec = (v: unknown): Q => (v && typeof v === 'object' ? (v as Q) : {});

function pointsFor(q: Q, a: A | null): number {
  if (!a || Object.keys(a).length === 0) return 0;
  switch (q.kind) {
    case 'flervalg':
    case 'skiller_seg_ut':
    case 'emoji':
    case 'bildevalg':
      return a.choice != null && num(a.choice) === num(q.correct) ? 100 : 0;
    case 'sant_usant':
      return a.value != null && a.value === q.correct ? 100 : 0;
    case 'flere_riktige': {
      const correct = new Set(list(q.correct).map(num));
      const chosen = new Set(list(a.choices).map(num));
      let good = 0;
      for (const c of chosen) if (correct.has(c)) good++;
      const bad = chosen.size - good;
      const n = correct.size === 0 ? 1 : correct.size;
      return Math.max(0, round((100 * (good - bad)) / n));
    }
    case 'tall':
    case 'aarstall':
    case 'fotoaar':
      return isNum(a.value) ? numberPoints(q, a.value) : 0;
    case 'rekkefolge': {
      const n = list(q.items).length;
      const order = a.order;
      if (!Array.isArray(order) || order.length !== n || n < 2) return 0;
      let good = 0;
      const pairs = (n * (n - 1)) / 2;
      for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) if (num(order[i]) < num(order[j])) good++;
      return Math.max(0, round(100 * ((2 * good) / pairs - 1)));
    }
    case 'par':
    case 'bildepar': {
      const n = list(q.kind === 'par' ? q.pairs : q.items).length;
      const match = list(a.match);
      let good = 0;
      for (let i = 0; i < match.length && i < n; i++) if (isNum(match[i]) && match[i] === i) good++;
      return round((100 * good) / (n === 0 ? 1 : n));
    }
    case 'kategori': {
      const items = list(q.items);
      const groups = list(a.groups);
      let good = 0;
      items.forEach((it, i) => {
        if (i < groups.length && isNum(groups[i]) && groups[i] === num(rec(it).group)) good++;
      });
      return round((100 * good) / (items.length === 0 ? 1 : items.length));
    }
    case 'lynrunde': {
      const st = list(q.statements);
      const values = list(a.values);
      let good = 0;
      st.forEach((s, i) => {
        if (i < values.length && typeof values[i] === 'boolean' && values[i] === rec(s).correct) good++;
      });
      return round((100 * good) / (st.length === 0 ? 1 : st.length));
    }
    case 'ledetrader': {
      if (a.choice == null || num(a.choice) !== num(q.correct)) return 0;
      const clues = Math.max(1, Math.min(3, isNum(a.clues) ? Math.trunc(a.clues) : 3));
      return [100, 60, 30][clues - 1]!;
    }
    case 'skriv':
      return textAccepted(list(q.answers).map(String), typeof a.text === 'string' ? a.text : null) ? 100 : 0;
    case 'zoom': {
      if (a.choice == null || num(a.choice) !== num(q.correct)) return 0;
      const zoom = Math.max(1, Math.min(3, isNum(a.zoom) ? Math.trunc(a.zoom) : 3));
      return [100, 70, 40][zoom - 1]!;
    }
    case 'tidsakse': {
      const items = list(q.items);
      const anchor = num(rec(q.anchor).year);
      const sides = list(a.sides);
      let good = 0;
      items.forEach((it, i) => {
        const year = num(rec(it).year);
        if (i < sides.length && isNum(sides[i]) && sides[i] === Math.sign(year - anchor)) good++;
      });
      return round((100 * good) / (items.length === 0 ? 1 : items.length));
    }
    case 'kart':
      return isNum(a.lat) && isNum(a.lon) ? mapPoints(q, a.lat, a.lon) : 0;
    case 'mer_mindre': {
      const items = list(q.items);
      const higher = list(a.higher);
      const n = items.length - 1;
      let good = 0;
      for (let k = 0; k < n; k++) {
        const up = num(rec(items[k + 1]).value) > num(rec(items[k]).value);
        if (k < higher.length && typeof higher[k] === 'boolean' && higher[k] === up) good++;
      }
      return round((100 * good) / (n < 1 ? 1 : n));
    }
  }
  return 0;
}

/** 100 innen `bull`, så lineært ned til 0 ved `fullMiss`. */
export function numberPoints(q: Q, value: number): number {
  const off = Math.abs(value - num(q.answer));
  const bull = isNum(q.bull) ? q.bull : 0;
  let full = isNum(q.fullMiss) ? q.fullMiss : 1;
  if (full < bull + 0.000001) full = bull + 0.000001;
  if (off <= bull) return 100;
  const p = round(100 * (1 - (off - bull) / (full - bull)));
  return Math.max(0, Math.min(99, p));
}

/** Avstanden i km (haversine), som `_kviss_km`. */
export function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Kart: 100 innen `bull` km (10), lineært til 0 ved `fullMiss` (400). */
export function mapPoints(q: Q, lat: number, lon: number): number {
  const d = kmBetween(num(q.lat), num(q.lon), lat, lon);
  return numberPoints({ answer: 0, bull: q.bull ?? 10, fullMiss: q.fullMiss ?? 400 }, d);
}

const UPPER = 'ÆØÅÄÖÜÉÈÁÀÔ';
const LOWER = 'æøåäöüéèáàô';

/** Som `_kviss_norm`: små bokstaver, bare bokstaver/tall, enkle mellomrom. */
export function normalizeAnswer(s: string | null | undefined): string {
  let out = '';
  for (const ch of s ?? '') {
    const i = UPPER.indexOf(ch);
    out += i >= 0 ? LOWER[i] : ch;
  }
  return out
    .replace(/[A-Z]/g, (m) => m.toLowerCase())
    .replace(/[^a-z0-9æøåäöüéèáàô ]/g, ' ')
    .replace(/ +/g, ' ')
    .trim();
}

/** Som `_kviss_text_ok`: likt = rett, ellers én skrivefeil fra fem tegn, to fra ni. */
export function textAccepted(answers: string[], given: string | null): boolean {
  const g = normalizeAnswer(given).replace(/ /g, '');
  if (!g) return false;
  for (const raw of answers) {
    const ok = normalizeAnswer(raw).replace(/ /g, '');
    if (!ok) continue;
    if (g === ok) return true;
    const allowed = ok.length >= 9 ? 2 : ok.length >= 5 ? 1 : 0;
    if (allowed > 0 && levenshtein(g, ok) <= allowed) return true;
  }
  return false;
}

export function levenshtein(a: string, b: string): number {
  const s = [...a];
  const t = [...b];
  let prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    prev = cur;
  }
  return prev[t.length]!;
}
