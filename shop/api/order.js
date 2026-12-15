import { send, isLocal, validSessionId, verifyPaid } from '../lib/util.js';

export default async function handler(req, res) {
  const id = new URL(req.url, 'http://x').searchParams.get('session_id');
  if (id === 'demo' && !process.env.STRIPE_SECRET_KEY && isLocal(req))
    return send(res, 200, { paid: true, email: 'demo@example.com', downloadUrl: '/api/download?session_id=demo' });
  if (!validSessionId(id) || !process.env.STRIPE_SECRET_KEY) return send(res, 400, { paid: false, error: 'Ungültige Bestellung' });
  try {
    const { ok, email } = await verifyPaid(id);
    return send(res, 200, ok ? { paid: true, email, downloadUrl: `/api/download?session_id=${id}` } : { paid: false });
  } catch (e) { return send(res, 502, { paid: false, error: 'Bestellung konnte nicht geprüft werden' }); }
}
