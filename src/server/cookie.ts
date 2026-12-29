// Signert informasjonskapsel: innholdet kan ikke endres uten hemmeligheten.
// Kapselen er `httpOnly`, så nettleserens kode ser den aldri.

import { createHmac, timingSafeEqual } from 'node:crypto';

const b64 = (s: string): string => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s: string): string => Buffer.from(s, 'base64url').toString('utf8');

const mac = (data: string, secret: string): string =>
  createHmac('sha256', secret).update(data).digest('base64url');

export function sign(value: unknown, secret: string): string {
  const data = b64(JSON.stringify(value));
  return `${data}.${mac(data, secret)}`;
}

export function verify(token: string | undefined, secret: string): unknown {
  if (!token) return null;
  const dot = token.lastIndexOf('.');
  if (dot < 1) return null;
  const data = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(mac(data, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(unb64(data)) as unknown;
  } catch {
    return null;
  }
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export function serializeCookie(name: string, value: string, opts: { secure: boolean; maxAge: number }): string {
  return [
    `${name}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${opts.maxAge}`,
    opts.secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ');
}
