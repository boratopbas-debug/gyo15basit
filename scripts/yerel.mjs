// Yerel deneme sunucusu: public/ klasörünü sunar, /api/* isteklerini netlify/functions/* fonksiyonlarına yönlendirir.
// Durum YEREL_DEPO klasöründe JSON olarak tutulur (varsayılan .yerel-depo). Kullanım: npm run yerel  →  http://localhost:8888
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

process.env.YEREL_DEPO ||= path.resolve('.yerel-depo');
const PORT = Number(process.env.PORT || 8888);
const TIP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.xlsx': 'application/octet-stream' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      const ad = url.pathname.slice(5).replace(/[^a-z-]/g, '');
      const mod = await import(path.resolve('netlify/functions', `${ad}.mjs`));
      const govde = await new Promise(r => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => r(b)); });
      const yanit = await mod.default(new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : govde }));
      res.writeHead(yanit.status, Object.fromEntries(yanit.headers));
      return res.end(await yanit.text());
    }
    let p = path.join('public', decodeURIComponent(url.pathname));
    if (p.endsWith('/')) p += 'index.html';
    if (!fs.existsSync(p)) { res.writeHead(404); return res.end('yok'); }
    res.writeHead(200, { 'Content-Type': TIP[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(e.stack || e));
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}  (depo: ${process.env.YEREL_DEPO})`));
