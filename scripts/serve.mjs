// Serve a static capture target on loopback.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] ?? dirname(fileURLToPath(import.meta.url)) + '/app');
const index = await readFile(resolve(root, 'index.html'));
const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.json': 'application/json', '.woff2': 'font/woff2', '.html': 'text/html', '.wasm': 'application/wasm', '.md': 'text/plain' };

const server = createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = resolve(root, '.' + path);
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403); res.end(); return; }
    const asset = (await stat(file).catch(() => null))?.isFile();
    if (!asset && (path.startsWith('/assets/') || !req.headers.accept?.includes('text/html'))) {
      res.writeHead(404); res.end(); return;
    }
    res.setHeader('Content-Type', asset ? types[extname(file)] ?? 'application/octet-stream' : 'text/html');
    res.end(req.method === 'HEAD' ? undefined : asset ? await readFile(file) : index);
  } catch {
    res.writeHead(400); res.end();
  }
});
server.listen(Number(process.env.PORT ?? 4190), '127.0.0.1', () => {
  console.log('Static capture target at http://127.0.0.1:' + server.address().port);
});
