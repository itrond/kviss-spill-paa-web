// HTML-maler uten bibliotek. Alt som settes inn i en mal escapes, med mindre
// det allerede er trygg HTML (laget med `html` eller `raw`).

export class Raw {
  readonly value: string;
  constructor(value: string) {
    this.value = value;
  }
  toString(): string {
    return this.value;
  }
}

export const raw = (s: string): Raw => new Raw(s);

export function esc(v: unknown): string {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function part(v: unknown): string {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Raw) return v.value;
  if (Array.isArray(v)) return v.map(part).join('');
  return esc(v);
}

/** `html\`<p>${tekst}</p>\`` — tekst escapes, `html`-biter settes inn som de er. */
export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = strings[0] ?? '';
  for (let i = 0; i < values.length; i++) {
    out += part(values[i]) + (strings[i + 1] ?? '');
  }
  return new Raw(out);
}

/** JSON som kan ligge i et HTML-attributt (ferdig escapet, så malen ikke gjør det to ganger). */
export const jsonAttr = (v: unknown): Raw => raw(esc(JSON.stringify(v)));
