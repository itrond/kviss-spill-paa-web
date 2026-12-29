// Kobler Node (Vercel-funksjonen og den lokale tjeneren) til `handle`, som
// bruker standard Request/Response.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { handle } from './app.ts';

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += b.length;
    // Forhåndsvisningen fra admin sender hele spørsmålet.
    if (size > 1024 * 1024) throw new Error('For stor forespørsel');
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}

export async function nodeHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const proto = String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0];
    const url = new URL(req.url ?? '/', `${proto}://${req.headers.host ?? 'localhost'}`);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
      else if (v !== undefined) headers.set(k, v);
    }
    const method = req.method ?? 'GET';
    const body = method === 'GET' || method === 'HEAD' ? undefined : new Uint8Array(await readBody(req));
    const response = await handle(new Request(url, { method, headers, body }));
    res.statusCode = response.status;
    response.headers.forEach((value, key) => {
      if (key !== 'set-cookie') res.setHeader(key, value);
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    console.error('Kviss:', e);
    res.statusCode = 500;
    res.end('Noe gikk galt');
  }
}
