// PanenPay Agent web UI — zero-dependency Node http server.
// Serves public/index.html and a JSON API over the local order ledger.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { loadOrders, loadKeys, getBalance, quoteOrder, PRICE_BOARD_IDR } from './lib.mjs';

const PORT = process.env.PORT || 4173;
const indexHtml = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

const json = (res, obj) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(indexHtml);
    }
    if (url.pathname === '/api/orders') return json(res, loadOrders());
    if (url.pathname === '/api/quote') {
      return json(res, quoteOrder({
        crop: url.searchParams.get('crop') || 'selada-kriting',
        kg: Number(url.searchParams.get('kg') || 10),
      }));
    }
    if (url.pathname === '/api/prices') return json(res, PRICE_BOARD_IDR);
    if (url.pathname === '/api/balances') {
      const keys = loadKeys();
      if (!keys) return json(res, { error: 'run npm run setup first' });
      const out = {};
      for (const role of ['buyer', 'farmer', 'escrow', 'coop']) {
        out[role] = { publicKey: keys[role].publicKey(), xlm: await getBalance(keys[role].publicKey()) };
      }
      return json(res, out);
    }
    res.writeHead(404); res.end('not found');
  } catch (e) {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: e.message }));
  }
}).listen(PORT, () => console.log(`PanenPay UI at http://localhost:${PORT}`));
