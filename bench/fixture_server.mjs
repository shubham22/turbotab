// Local pages for tests and benchmarks. Every tool talks to the same server.
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'pages');
const pages = new Map(readdirSync(dir).map(f => ['/' + f, readFileSync(join(dir, f))]));
const names = ['Canvas tent', 'Wool blanket', 'Camp stove', 'Trail lantern', 'Steel mug', 'Rope coil', 'Folding saw', 'Map case', 'Water filter', 'Dry sack', 'Bow drill', 'Tin plate'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Starts the fixture server. `orders` and `cart` let a benchmark check results on the server side. */
export function startFixtureServer(port = 0) {
  const state = { cart: 0, orders: [], hits: [] };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    state.hits.push(url.pathname);
    let body = ''; for await (const c of req) body += c;
    const json = (o, ms) => sleep(ms).then(() => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o)));
    if (url.pathname === '/api/cart') { state.cart++; return json({ count: state.cart }, 80); }
    if (url.pathname === '/api/search') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const all = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, name: names[i % 12] + (i > 11 ? ' XL' : ''), price: (12 + i * 7.5).toFixed(2) }));
      return json(all.filter(p => p.name.toLowerCase().includes(q)), 100);
    }
    if (url.pathname === '/api/order') { const d = JSON.parse(body); state.orders.push(d); return json({ id: 1000 + state.orders.length, name: d.name }, 80); }
    if (url.pathname === '/redirect') return res.writeHead(302, { location: url.searchParams.get('to') }).end();
    if (url.pathname === '/file.bin') return res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename=file.bin' }).end('x');
    const page = pages.get(url.pathname === '/' ? '/shop.html' : url.pathname);
    if (!page) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page);
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ port: server.address().port, state, close: () => { server.closeAllConnections(); server.close(); } })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) startFixtureServer(+process.argv[2] || 8931).then(s => console.log('listening on ' + s.port));
