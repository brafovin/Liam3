// Ende-zu-Ende-Test: lokaler Server + gefälschte Stripe-API. Prüft Kauf, Download-Schutz, Webhook, S3-Signatur.
import http from 'node:http';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from './server.js';
import { presign } from './lib/util.js';
import { verifySignature } from './api/webhook.js';

const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
// --- Fake Stripe ---
const sessions = {}; let lastParams = '';
const fake = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
    lastParams = decodeURIComponent(body);
    sessions['cs_test_PAID1234567890'] = { payment_status: 'paid', amount_total: 300, currency: 'eur', metadata: { shop: 'game' }, customer_details: { email: 'kunde@example.com' } };
    return res.end(JSON.stringify({ id: 'cs_test_NEW1234567890', url: 'https://checkout.stripe.test/pay/cs_test_NEW1234567890' }));
  }
  const m = req.url.match(/^\/v1\/checkout\/sessions\/(.+)$/);
  if (m && sessions[m[1]]) return res.end(JSON.stringify(sessions[m[1]]));
  res.statusCode = 404; res.end(JSON.stringify({ error: { message: 'No such session' } }));
});
sessions['cs_test_UNPAID123456789'] = { payment_status: 'unpaid', amount_total: 300, currency: 'eur', metadata: { shop: 'game' } };
sessions['cs_test_WRONGAMT1234567'] = { payment_status: 'paid', amount_total: 1, currency: 'eur', metadata: { shop: 'game' } };
sessions['cs_test_OTHERSHOP12345'] = { payment_status: 'paid', amount_total: 300, currency: 'eur', metadata: { shop: 'other' } };

const fp = await listen(fake);
process.env.STRIPE_API_BASE = `http://127.0.0.1:${fp}`; process.env.STRIPE_SECRET_KEY = 'sk_test_x'; process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
process.env.SITE_URL = 'https://shop.example'; process.env.GAME_FILE_PATH = 'private/test-game.zip';
const { writeFileSync, rmSync } = await import('node:fs'); writeFileSync('private/test-game.zip', 'GAMEDATA');
const app = createServer(), port = await listen(app), base = `http://127.0.0.1:${port}`;
let n = 0; const ok = (m) => console.log('  ✓', m, `(${++n})`);

// 1) Checkout: braucht Zustimmung, Preis kommt vom Server, nicht vom Client
let r = await fetch(base + '/api/checkout', { method: 'POST', body: JSON.stringify({}) }); assert.equal(r.status, 400); ok('Checkout ohne Widerrufs-Zustimmung abgelehnt');
r = await fetch(base + '/api/checkout', { method: 'POST', body: JSON.stringify({ consent: true, amount: 1, price: 1 }) }); const d = await r.json();
assert.equal(r.status, 200); assert.match(d.url, /^https:\/\/checkout\.stripe\.test/); ok('Checkout liefert Stripe-URL');
assert.match(lastParams, /unit_amount\]=300/); assert.match(lastParams, /currency\]=eur/); assert.match(lastParams, /success_url=https:\/\/shop\.example\/success\.html\?session_id=\{CHECKOUT_SESSION_ID\}/); ok('Preis 300 Cent / EUR serverseitig fix, Client-Preis ignoriert');
r = await fetch(base + '/api/checkout'); assert.equal(r.status, 405); ok('GET auf Checkout → 405');

// 2) Download nur für Käufer
const dl = (id) => fetch(`${base}/api/download${id === undefined ? '' : '?session_id=' + id}`);
assert.equal((await dl()).status, 403); ok('Download ohne Session → 403');
assert.equal((await dl('demo')).status, 403); ok('Demo-Session mit Stripe-Key → 403');
assert.equal((await dl('../../etc/passwd')).status, 403); ok('Manipulierte ID → 403');
assert.equal((await dl('cs_test_UNPAID123456789')).status, 403); ok('Unbezahlte Session → 403');
assert.equal((await dl('cs_test_WRONGAMT1234567')).status, 403); ok('Falscher Betrag → 403');
assert.equal((await dl('cs_test_OTHERSHOP12345')).status, 403); ok('Fremde Session → 403');
assert.equal((await dl('cs_test_DOESNOTEXIST123')).status, 502); ok('Unbekannte Session → kein Zugriff');
r = await dl('cs_test_PAID1234567890'); assert.equal(r.status, 200); assert.equal(await r.text(), 'GAMEDATA'); assert.match(r.headers.get('content-disposition'), /attachment/); ok('Bezahlte Session → Datei wird geladen');
r = await fetch(`${base}/api/order?session_id=cs_test_PAID1234567890`); const o = await r.json(); assert.equal(o.paid, true); assert.equal(o.email, 'kunde@example.com'); ok('Order-API bestätigt Zahlung');
r = await fetch(`${base}/api/order?session_id=cs_test_UNPAID123456789`); assert.equal((await r.json()).paid, false); ok('Order-API: unbezahlt = false');
r = await fetch(base + '/private/test-game.zip'); assert.equal(r.status, 404); ok('private/ nicht öffentlich erreichbar');
r = await fetch(base + '/%2e%2e/server.js'); assert.notEqual(r.status, 200); ok('Path-Traversal blockiert');

// 3) S3-Presign gegen das offizielle AWS-Beispiel
const ex = presign({ host: 'examplebucket.s3.amazonaws.com', path: '/test.txt', region: 'us-east-1', accessKey: 'AKIAIOSFODNN7EXAMPLE', secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', expires: 86400, now: new Date('2013-05-24T00:00:00Z') });
assert.equal(ex.signature, 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'); ok('S3-Signatur entspricht dem AWS-Referenzbeispiel');

// 4) Webhook-Signatur
const evt = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_PAID1234567890', payment_status: 'paid', amount_total: 300, metadata: { shop: 'game' }, customer_details: { email: 'k@example.com' } } } });
const t = Math.floor(Date.now() / 1000), sig = (s, ts = t) => `t=${ts},v1=${createHmac('sha256', s).update(`${ts}.${evt}`).digest('hex')}`;
assert.equal(verifySignature(evt, sig('whsec_test'), 'whsec_test'), true); assert.equal(verifySignature(evt, sig('falsch'), 'whsec_test'), false); assert.equal(verifySignature(evt, sig('whsec_test', t - 1000), 'whsec_test'), false); ok('Webhook-Signaturprüfung (gültig / falsch / abgelaufen)');
r = await fetch(base + '/api/webhook', { method: 'POST', body: evt, headers: { 'stripe-signature': 'bad' } }); assert.equal(r.status, 400); ok('Webhook mit falscher Signatur → 400');
r = await fetch(base + '/api/webhook', { method: 'POST', body: evt, headers: { 'stripe-signature': sig('whsec_test') } }); assert.equal(r.status, 200); ok('Webhook mit gültiger Signatur → 200');

// 5) Kontaktformular + Seiten
r = await fetch(base + '/api/contact', { method: 'POST', body: JSON.stringify({ name: 'A', email: 'kaputt', message: 'hi' }) }); assert.equal(r.status, 400); ok('Kontakt: ungültige Eingabe → 400');
r = await fetch(base + '/api/contact', { method: 'POST', body: JSON.stringify({ name: 'Max', email: 'm@example.com', message: 'Hallo Welt' }) }); assert.equal(r.status, 200); ok('Kontakt (lokal, ohne Mail-Dienst) → 200');
for (const p of ['/', '/success', '/impressum', '/datenschutz', '/widerruf', '/styles.css', '/app.js', '/config.js']) { r = await fetch(base + p); assert.equal(r.status, 200, p); }
ok('Alle Seiten & Assets erreichbar'); assert.match(r.headers.get('content-security-policy') || '', /default-src 'self'/); ok('Sicherheits-Header gesetzt');

rmSync('private/test-game.zip'); app.close(); fake.close(); console.log(`\nALLE ${n} TESTS OK`); process.exit(0);
