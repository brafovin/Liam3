import { PRICE_CENTS, CURRENCY, gameName, send, readJson, siteUrl, isLocal, stripe } from '../lib/util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Methode nicht erlaubt' }, { Allow: 'POST' });
  const body = await readJson(req);
  if (!body) return send(res, 400, { error: 'Ungültige Anfrage' });
  if (body.consent !== true) return send(res, 400, { error: 'Bitte bestätige zuerst die Hinweise zum Widerrufsrecht.' });
  const site = siteUrl(req);

  if (!process.env.STRIPE_SECRET_KEY) {
    // Nur lokal: Demo-Modus zum Ausprobieren. Auf einem echten Server NIE.
    if (isLocal(req)) return send(res, 200, { url: `${site}/success.html?session_id=demo` });
    return send(res, 503, { error: 'Der Shop ist noch nicht eingerichtet (STRIPE_SECRET_KEY fehlt).' });
  }
  try {
    const s = await stripe('/v1/checkout/sessions', { method: 'POST', params: {
      mode: 'payment', locale: 'de',
      line_items: { 0: { quantity: 1, price_data: { currency: CURRENCY, unit_amount: PRICE_CENTS, product_data: { name: gameName() } } } },
      success_url: `${site}/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/#kaufen`,
      metadata: { shop: 'game', withdrawal_waiver: 'accepted' },
    } });
    return send(res, 200, { url: s.url });
  } catch (e) {
    console.error('checkout', e.message);
    return send(res, 502, { error: 'Die Zahlung konnte nicht gestartet werden. Bitte versuche es später erneut.' });
  }
}
