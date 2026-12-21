// Local test server: serves the site and runs /api/* like Vercel does.
// Usage: node scripts/dev-server.js  (data lives in memory, login with the test button)
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 5180);
process.env.AGENDA_DEV = '1';
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'solo-para-pruebas-locales-123';
process.env.ADMIN_EMAILS = process.env.ADMIN_EMAILS || 'prueba@local';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.pdf': 'application/pdf' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const api = url.pathname.match(/^\/api\/([a-z-]+)$/);
  if (api) {
    const file = path.join(ROOT, 'api', `${api[1]}.js`);
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('{}'); }
    req.query = Object.fromEntries(url.searchParams);
    try { return await require(file)(req, res); } catch (e) { res.statusCode = 500; return res.end(String(e)); }
  }
  let p = path.join(ROOT, decodeURIComponent(url.pathname));
  if (!p.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p)) { res.statusCode = 404; return res.end('No existe'); }
  res.setHeader('Content-Type', TIPOS[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
}).listen(PORT, () => console.log(`Agenda local en http://localhost:${PORT}/admin/`));
