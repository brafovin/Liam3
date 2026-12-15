import { createHmac, timingSafeEqual } from 'node:crypto';
import { send, readRaw, siteUrl, sendMail, gameName, esc, validSessionId, PRICE_CENTS } from '../lib/util.js';

export const config = { api: { bodyParser: false } };

export function verifySignature(raw, header, secret, now = Date.now()) {
  const parts = Object.fromEntries(String(header || '').split(',').map((p) => p.split('=')));
  if (!parts.t || !parts.v1 || Math.abs(now / 1000 - Number(parts.t)) > 300) return false;
  const exp = createHmac('sha256', secret).update(`${parts.t}.${raw}`).digest('hex');
  const a = Buffer.from(exp), b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, 'Methode nicht erlaubt', { Allow: 'POST' });
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return send(res, 503, 'Webhook nicht konfiguriert');
  let raw; try { raw = await readRaw(req, 1_000_000); } catch { return send(res, 413, 'Zu groß'); }
  if (!verifySignature(raw, req.headers['stripe-signature'], secret)) return send(res, 400, 'Ungültige Signatur');
  let ev; try { ev = JSON.parse(raw); } catch { return send(res, 400, 'Ungültig'); }
  const s = ev.data?.object;
  if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(ev.type)
      && s?.payment_status === 'paid' && s.metadata?.shop === 'game' && s.amount_total === PRICE_CENTS && validSessionId(s.id)) {
    const to = s.customer_details?.email;
    if (to && process.env.RESEND_API_KEY && process.env.MAIL_FROM) {
      const link = `${siteUrl(req)}/api/download?session_id=${s.id}`;
      try {
        await sendMail({ to, subject: `Dein Download: ${gameName()}`, html:
          `<p>Danke für deinen Kauf von <b>${esc(gameName())}</b>!</p><p><a href="${esc(link)}">Hier kannst du das Spiel herunterladen</a></p><p>Bewahre diese E-Mail auf – der Link bleibt für dich gültig.</p>` });
      } catch (e) { console.error('mail', e.message); return send(res, 500, 'Mail-Fehler'); } // Stripe versucht es erneut
    }
  }
  return send(res, 200, { received: true });
}
