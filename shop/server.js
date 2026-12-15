// Lokaler Server (Entwicklung/Test) – nutzt dieselben Handler wie Vercel. Auf Vercel wird er nicht gebraucht.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url)), pub = path.join(root, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.ico': 'image/x-icon' };
const SEC = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; frame-src https://www.youtube-nocookie.com; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" };

export function createServer() {
  return http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(SEC)) res.setHeader(k, v);
    try {
      const u = new URL(req.url, 'http://x');
      if (u.pathname.startsWith('/api/')) {
        const name = u.pathname.slice(5);
        if (!/^[a-z]+$/.test(name)) { res.statusCode = 404; return res.end('Not found'); }
        let mod; try { mod = await import(pathToFileURL(path.join(root, 'api', name + '.js'))); } catch { res.statusCode = 404; return res.end('Not found'); }
        return await mod.default(req, res);
      }
      let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html'; if (!path.extname(p)) p += '.html';
      const file = path.join(pub, p);
      if (!file.startsWith(pub + path.sep)) { res.statusCode = 403; return res.end('Forbidden'); }
      const data = await readFile(file);
      res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-cache');
      res.end(data);
    } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'EISDIR') { res.statusCode = 404; res.end('Seite nicht gefunden'); }
      else { console.error(e); res.statusCode = 500; res.end('Serverfehler'); }
    }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3100;
  createServer().listen(port, () => console.log(`Shop läuft auf http://localhost:${port}` + (process.env.STRIPE_SECRET_KEY ? '' : '  (Demo-Modus: kein STRIPE_SECRET_KEY)')));
}
