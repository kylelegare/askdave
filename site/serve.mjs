// Local preview: npm run build, then npm start. /privacy serves privacy.html, as Cloudflare does.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const dist = new URL('dist/', import.meta.url);
const port = process.env.PORT ?? 4173;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain',
};
// Use the real security headers locally, so anything they block shows up here first.
const headers = Object.fromEntries(
  (await readFile(new URL('_headers', dist), 'utf8'))
    .split('\n').filter((l) => /^\s+\S+:/.test(l))
    .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]),
);

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const path = pathname === '/' ? '/index.html' : extname(pathname) ? pathname : `${pathname}.html`;
  try {
    const body = await readFile(new URL(`.${path}`, dist));
    res.writeHead(200, { ...headers, 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404, { ...headers, 'content-type': types['.html'] }).end(await readFile(new URL('404.html', dist)));
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
