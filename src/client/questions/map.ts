// «Hvor i Norge?»: Norgeskartet fra appen (assets/norge_kart.json, Natural
// Earth, offentlig eiendom) som SVG. Sinusprojeksjon rundt 15° øst, som appen:
// x = (lon − 15)·cos(lat), y = −lat.

import type { Play } from '../../shared/play.ts';
import { button, el, figure, vibrate } from '../dom.ts';
import type { Answer } from './types.ts';

const LON0 = 15;
const SVG = 'http://www.w3.org/2000/svg';

const project = (lat: number, lon: number): [number, number] => [(lon - LON0) * Math.cos((lat * Math.PI) / 180), -lat];
const unproject = (x: number, y: number): [number, number] => {
  const lat = -y;
  return [lat, x / Math.cos((lat * Math.PI) / 180) + LON0];
};

interface MapData {
  norway: number[][];
  neighbours: number[][];
}

let loading: Promise<MapData> | null = null;
const load = () => (loading ??= fetch('/data/norge_kart.json').then((r) => r.json() as Promise<MapData>));

function pathOf(rings: number[][], grow?: (x: number, y: number) => void): string {
  let d = '';
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      const [x, y] = project(r[i + 1]! / 1000, r[i]! / 1000);
      grow?.(x, y);
      d += `${i === 0 ? 'M' : 'L'}${x.toFixed(3)} ${y.toFixed(3)}`;
    }
    d += 'Z';
  }
  return d;
}

const svgEl = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};

async function buildMap(): Promise<{ svg: SVGSVGElement; full: [number, number, number, number] }> {
  const data = await load();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const norway = pathOf(data.norway, (x, y) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  });
  const pad = 0.35;
  const full: [number, number, number, number] = [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad];
  const svg = svgEl('svg', { viewBox: full.join(' '), class: 'norway', preserveAspectRatio: 'xMidYMid meet' }) as SVGSVGElement;
  svg.append(
    svgEl('rect', { x: full[0] - 5, y: full[1] - 5, width: full[2] + 10, height: full[3] + 10, class: 'sea' }),
    svgEl('path', { d: pathOf(data.neighbours), class: 'neighbours', 'fill-rule': 'evenodd' }),
    svgEl('path', { d: norway, class: 'land', 'fill-rule': 'evenodd' }),
  );
  return { svg, full };
}

function pinAt(svg: SVGSVGElement, lat: number, lon: number, cls: string, r: number): SVGElement {
  const [x, y] = project(lat, lon);
  const g = svgEl('g', { class: `pin ${cls}` });
  g.append(svgEl('circle', { cx: x, cy: y, r: r * 2.2, class: 'halo' }), svgEl('circle', { cx: x, cy: y, r }));
  svg.append(g);
  return g;
}

export function map(p: Play, answer: Answer): HTMLElement {
  const wrap = el('div', { class: 'map' }, el('div', { class: 'loading' }, el('div', { class: 'spinner' })));
  const go = button('Svar', () => pin && answer({ lat: pin[0], lon: pin[1] }), 'btn');
  go.disabled = true;
  const zoomBtn = button('Zoom inn', () => toggleZoom(), 'btn secondary');
  zoomBtn.disabled = true;
  const info = el('p', { class: 'hint' }, 'Trykk på kartet der du tror stedet ligger.');
  let pin: [number, number] | null = null;
  let zoomed = false;
  let svg: SVGSVGElement | null = null;
  let full: [number, number, number, number] = [0, 0, 1, 1];
  let mark: SVGElement | null = null;
  const radius = () => (zoomed ? 0.06 : 0.16);
  const draw = () => {
    if (!svg || !pin) return;
    mark?.remove();
    mark = pinAt(svg, pin[0], pin[1], 'mine', radius());
  };
  const toggleZoom = () => {
    if (!svg) return;
    zoomed = !zoomed;
    if (zoomed && pin) {
      const [x, y] = project(pin[0], pin[1]);
      const w = full[2] / 3.2;
      const h = full[3] / 3.2;
      svg.setAttribute('viewBox', `${x - w / 2} ${y - h / 2} ${w} ${h}`);
    } else {
      svg.setAttribute('viewBox', full.join(' '));
    }
    zoomBtn.textContent = zoomed ? 'Zoom ut' : 'Zoom inn';
    draw();
  };
  void buildMap().then((m) => {
    svg = m.svg;
    full = m.full;
    svg.addEventListener('click', (e) => {
      const pt = svg!.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const ctm = svg!.getScreenCTM();
      if (!ctm) return;
      const loc = pt.matrixTransform(ctm.inverse());
      const [lat, lon] = unproject(loc.x, loc.y);
      if (lat < 57 || lat > 72 || lon < 3 || lon > 32) return;
      vibrate();
      pin = [lat, lon];
      draw();
      go.disabled = false;
      zoomBtn.disabled = false;
      info.textContent = zoomed ? 'Trykk for å flytte nåla.' : 'Flytt nåla ved å trykke igjen, eller zoom inn og finjuster.';
    });
    wrap.replaceChildren(svg);
  });
  return el('div', {}, figure(p.image), info, wrap, el('div', { class: 'actions two' }, zoomBtn, go));
}

/** Fasiten: det riktige stedet (grønt), nåla mi (rød) og en strek mellom. */
export async function mapReveal(host: HTMLElement): Promise<void> {
  const d = JSON.parse(host.dataset.reveal ?? '{}') as { lat: number; lon: number; given: { lat: number; lon: number } | null };
  const { svg } = await buildMap();
  if (d.given) {
    const [x1, y1] = project(d.lat, d.lon);
    const [x2, y2] = project(d.given.lat, d.given.lon);
    svg.append(svgEl('line', { x1, y1, x2, y2, class: 'miss' }));
    pinAt(svg, d.given.lat, d.given.lon, 'mine', 0.16);
  }
  pinAt(svg, d.lat, d.lon, 'truth', 0.18);
  host.replaceChildren(svg);
}
