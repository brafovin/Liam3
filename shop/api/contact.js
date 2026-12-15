import { send, readJson, isLocal, sendMail, esc, gameName } from '../lib/util.js';

const hits = new Map(); // einfaches Rate-Limit pro Instanz
export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Methode nicht erlaubt' }, { Allow: 'POST' });
  const b = await readJson(req);
  if (!b) return send(res, 400, { error: 'Ungültige Anfrage' });
  if (b.website) return send(res, 200, { ok: true }); // Honeypot
  const name = String(b.name || '').trim().slice(0, 100), email = String(b.email || '').trim().slice(0, 200), msg = String(b.message || '').trim().slice(0, 4000);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || msg.length < 5) return send(res, 400, { error: 'Bitte fülle alle Felder korrekt aus.' });
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0], now = Date.now();
  if ((hits.get(ip) || []).filter((t) => now - t < 600_000).length >= 5) return send(res, 429, { error: 'Zu viele Nachrichten. Bitte warte kurz.' });
  hits.set(ip, [...(hits.get(ip) || []), now]);
  const to = process.env.CONTACT_EMAIL;
  if (!to || !process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
    if (isLocal(req)) { console.log('[Kontakt Demo]', { name, email, msg }); return send(res, 200, { ok: true, demo: true }); }
    return send(res, 503, { error: 'Das Formular ist noch nicht eingerichtet.', fallback: true });
  }
  try { await sendMail({ to, replyTo: email, subject: `Kontakt ${gameName()}: ${name}`, html: `<p><b>${esc(name)}</b> (${esc(email)})</p><p>${esc(msg).replace(/\n/g, '<br>')}</p>` }); return send(res, 200, { ok: true }); }
  catch { return send(res, 502, { error: 'Nachricht konnte nicht gesendet werden.', fallback: true }); }
}
