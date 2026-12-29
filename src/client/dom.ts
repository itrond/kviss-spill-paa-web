// Små hjelpere for DOM uten rammeverk.

export type Child = Node | string | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | number | undefined | ((e: Event) => void)> = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') e.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    e.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return e;
}

export const LETTERS = 'ABCDEFGH';

export function vibrate(ms = 10): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* ikke støttet */
  }
}

/** Et bilde med kreditering under (lisensen krever den). */
export function figure(img: { url: string; credit?: string; license?: string } | undefined, cls = ''): HTMLElement | null {
  if (!img) return null;
  return el(
    'figure',
    { class: `img ${cls}` },
    el('img', { src: img.url, alt: '', decoding: 'async' }),
    img.credit ? el('figcaption', {}, `${img.credit}${img.license ? ` · ${img.license}` : ''}`) : null,
  );
}

export function button(label: string | Node, onclick: () => void, cls = 'btn'): HTMLButtonElement {
  return el('button', { type: 'button', class: cls, onclick: () => onclick() }, label);
}
