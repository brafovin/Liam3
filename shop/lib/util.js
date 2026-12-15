import { createHmac, createHash } from 'node:crypto';

export const PRICE_CENTS = 300; // Preis wird NUR hier (serverseitig) festgelegt: 3,00 EUR
export const CURRENCY = 'eur';
export const gameName = () => process.env.GAME_NAME || 'Dein Spielname';

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  res.setHeader('Content-Type', isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(isObj ? JSON.stringify(body) : String(body ?? ''));
}

export async function readRaw(req, limit = 100_000) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new Error('too large'); chunks.push(c); }
  return Buffer.concat(chunks).toString('utf8');
}
export async function readJson(req) { try { return JSON.parse((await readRaw(req)) || '{}'); } catch { return null; } }

export function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const proto = req.headers['x-forwarded-proto'] || (/^localhost|^127\./.test(host) ? 'http' : 'https');
  return `${proto}://${host}`;
}
export function isLocal(req) { return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(String(req.headers.host || '')); }

// ---- Stripe (reines REST, keine Abhängigkeit) ----
export function form(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v && typeof v === 'object') form(v, key, out); else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(v)}`);
  }
  return out;
}
export async function stripe(path, { method = 'GET', params } = {}) {
  const base = process.env.STRIPE_API_BASE || 'https://api.stripe.com';
  const r = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params ? form(params).join('&') : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data?.error?.message || 'Stripe-Fehler'); e.status = r.status; throw e; }
  return data;
}
export const validSessionId = (id) => typeof id === 'string' && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id);

// Prüft bei Stripe, dass die Session wirklich bezahlt ist und zu DIESEM Shop gehört.
export async function verifyPaid(sessionId) {
  const s = await stripe(`/v1/checkout/sessions/${sessionId}`);
  const ok = s.payment_status === 'paid' && s.amount_total === PRICE_CENTS && s.currency === CURRENCY && s.metadata?.shop === 'game';
  return { ok, email: s.customer_details?.email || null };
}

// ---- S3 / R2 Presigned URL (SigV4), Link ist zeitlich begrenzt ----
const hmac = (k, d) => createHmac('sha256', k).update(d).digest();
const sha = (d) => createHash('sha256').update(d).digest('hex');
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
export function presign({ host, path, region, accessKey, secretKey, expires = 600, now = new Date(), extra = {} }) {
  const amz = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); const day = amz.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const q = { 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${accessKey}/${scope}`, 'X-Amz-Date': amz, 'X-Amz-Expires': String(expires), 'X-Amz-SignedHeaders': 'host', ...extra };
  const qs = Object.keys(q).sort().map((k) => `${enc(k)}=${enc(q[k])}`).join('&');
  const uri = path.split('/').map(enc).join('/');
  const canonical = ['GET', uri, qs, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const sts = ['AWS4-HMAC-SHA256', amz, scope, sha(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac('AWS4' + secretKey, day), region), 's3'), 'aws4_request');
  const sig = createHmac('sha256', key).update(sts).digest('hex');
  return { url: `https://${host}${uri}?${qs}&X-Amz-Signature=${sig}`, signature: sig };
}
export function s3Url(filename) {
  const e = process.env; const region = e.S3_REGION || 'us-east-1';
  const host = e.S3_ENDPOINT ? new URL(e.S3_ENDPOINT).host : `s3.${region}.amazonaws.com`;
  return presign({ host, path: `/${e.S3_BUCKET}/${e.S3_KEY}`, region, accessKey: e.S3_ACCESS_KEY_ID, secretKey: e.S3_SECRET_ACCESS_KEY,
    extra: { 'response-content-disposition': `attachment; filename="${filename}"` } }).url;
}

export async function sendMail({ to, subject, html, replyTo }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!r.ok) throw new Error('Mailversand fehlgeschlagen');
}
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
