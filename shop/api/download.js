import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { send, isLocal, validSessionId, verifyPaid, s3Url } from '../lib/util.js';

export default async function handler(req, res) {
  const id = new URL(req.url, 'http://x').searchParams.get('session_id');
  const demo = id === 'demo' && !process.env.STRIPE_SECRET_KEY && isLocal(req);
  if (!demo) {
    if (!validSessionId(id) || !process.env.STRIPE_SECRET_KEY) return send(res, 403, 'Kein Zugriff.');
    try { if (!(await verifyPaid(id)).ok) return send(res, 403, 'Zahlung nicht bestätigt. Kein Zugriff.'); }
    catch { return send(res, 502, 'Bestellung konnte nicht geprüft werden.'); }
  }
  const e = process.env;
  const filename = path.basename(e.S3_KEY || e.GAME_FILE_PATH || 'spiel.zip');
  if (!demo && e.S3_BUCKET && e.S3_KEY && e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY) {
    res.statusCode = 302; res.setHeader('Location', s3Url(filename)); res.setHeader('Cache-Control', 'no-store'); return res.end();
  }
  if (!demo && e.GAME_DOWNLOAD_URL) { res.statusCode = 302; res.setHeader('Location', e.GAME_DOWNLOAD_URL); res.setHeader('Cache-Control', 'no-store'); return res.end(); }
  const file = path.resolve(e.GAME_FILE_PATH || 'private/game.zip');
  if (!demo && existsSync(file)) {
    res.statusCode = 200; res.setHeader('Content-Type', 'application/octet-stream'); res.setHeader('Content-Length', statSync(file).size);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`); res.setHeader('Cache-Control', 'no-store');
    return createReadStream(file).pipe(res);
  }
  if (demo) return send(res, 200, 'Platzhalter-Datei (Demo-Modus). Hier würde dein Spiel liegen.\n', { 'Content-Disposition': 'attachment; filename="Platzhalter-Spiel.txt"' });
  return send(res, 503, 'Die Spieldatei ist noch nicht hinterlegt. Bitte kontaktiere den Support.');
}
