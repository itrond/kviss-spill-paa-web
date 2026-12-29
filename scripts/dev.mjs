// Lokal tjener: statiske filer fra public/, alt annet til samme `handle` som på Vercel.
// `npm run dev` bygger først.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const port = Number(process.env.PORT ?? 5191);
const entry = resolve(fileURLToPath(new URL('../dist/server/node.js', import.meta.url)));
const { nodeHandler } = await import(pathToFileURL(entry).href);

const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.map': 'application/json',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  const file = normalize(join(root, path));
  if (extname(path) && file.startsWith(root) && existsSync(file) && statSync(file).isFile()) {
    res.writeHead(200, {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    createReadStream(file).pipe(res);
    return;
  }
  void nodeHandler(req, res);
}).listen(port, () => console.log(`Kviss: http://localhost:${port}/`));
