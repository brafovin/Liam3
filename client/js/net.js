// Connection layer: handshake, heartbeat/ping, timeouts, automatic reconnect with backoff, and a hub that can
// switch between a real server and the in-browser offline mode.
export const PROTO = 2;
const LS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };

// Where is the game server? ?server=host[:port] (saved), saved option, or same origin (server build only).
export function resolveServer(standalone) {
  let url = null;
  try { const q = new URLSearchParams(location.search).get('server'); if (q) { try { localStorage.setItem('bd_server', JSON.stringify(q)); } catch { /* ignore */ } } } catch { /* ignore */ }
  const saved = LS('bd_server', '');
  const raw = String(saved || '').trim();
  if (raw) url = /^wss?:\/\//i.test(raw) ? raw : `${/^(localhost|127\.|192\.168\.|10\.)/.test(raw) ? 'ws' : 'wss'}://${raw.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  else if (!standalone && /^https?:$/.test(location.protocol)) url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
  return url;
}

export class Net {
  constructor() {
    this.ws = null; this.handlers = {}; this.state = 'idle'; this.open = false; this.ping = 0; this.attempt = 0;
    this.url = null; this.creds = null; this.intentional = false; this.hb = null; this.lastPong = 0; this.rt = null; this.gen = 0; this.server = null;
  }
  on(type, fn) { this.handlers[type] = fn; }
  _dispatch(m) { const h = this.handlers[m.t]; if (h) h(m); if (this.handlers['*']) this.handlers['*'](m); }
  _status(state, extra = {}) { this.state = state; this._dispatch({ t: 'net', state, attempt: this.attempt, ping: this.ping, ...extra }); }

  // Opens a socket and waits for the server's handshake. Rejects with Error(reason): timeout | refused | proto | closed
  _open(timeout) {
    return new Promise((resolve, reject) => {
      let done = false, ws;
      const fail = (reason) => { if (done) return; done = true; clearTimeout(tm); try { ws && ws.close(); } catch { /* ignore */ } reject(new Error(reason)); };
      const tm = setTimeout(() => fail('timeout'), timeout);
      try { ws = new WebSocket(this.url); } catch { return fail('refused'); }
      ws.onerror = () => fail('refused');
      ws.onclose = () => { if (!done) fail('refused'); else this._onClose(ws); };
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'hi' && !done) {
          if (m.v !== PROTO) return fail('proto');
          done = true; clearTimeout(tm); this.ws = ws; this.open = true; this.server = m; this.lastPong = Date.now(); this._beat(); resolve(m); return;
        }
        if (ws !== this.ws) return;
        if (m.t === 'pong') { this.ping = Math.max(0, Math.round(Date.now() - m.ts)); this.lastPong = Date.now(); this._dispatch({ t: 'net', state: this.state, attempt: this.attempt, ping: this.ping }); return; }
        if (m.t === 'kicked') { this.intentional = true; this._status('kicked', { msg: m.msg }); }
        this._dispatch(m);
      };
    });
  }
  async connect(url, timeout = 5000) {
    this.url = url; this.intentional = false; this.attempt = 0; this._status('connecting');
    try { await this._open(timeout); } catch (e) { this._status('failed', { reason: e.message }); throw e; }
    this._status('open');
  }
  login(creds) { this.creds = creds; this.send({ t: 'hello', ...creds }); }
  send(o) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(o)); return true; } return false; }
  close() { this.intentional = true; clearInterval(this.hb); clearTimeout(this.rt); this.open = false; try { this.ws && this.ws.close(); } catch { /* ignore */ } this._status('closed'); }

  _beat() {
    clearInterval(this.hb);
    this.hb = setInterval(() => {
      if (!this.open) return;
      if (Date.now() - this.lastPong > 12000) { try { this.ws.close(); } catch { /* ignore */ } return; } // silent connection: force a reconnect
      this.send({ t: 'ping', ts: Date.now() });
    }, 4000);
    this.send({ t: 'ping', ts: Date.now() });
  }
  _onClose(ws) {
    if (ws !== this.ws) return;
    this.open = false; clearInterval(this.hb);
    if (this.intentional) return;
    this._reconnect();
  }
  async _reconnect() {
    const gen = ++this.gen; this.attempt = 0;
    const started = Date.now();
    while (!this.intentional && gen === this.gen) {
      this.attempt++; this._status('reconnecting');
      const delay = Math.min(6000, 400 * 2 ** Math.min(this.attempt - 1, 4)) * (0.8 + Math.random() * 0.4);
      await new Promise((r) => (this.rt = setTimeout(r, this.attempt === 1 ? 250 : delay)));
      if (this.intentional || gen !== this.gen) return;
      try {
        await this._open(5000);
        this.attempt = 0; this._status('open', { restored: true });
        if (this.creds) this.send({ t: 'hello', ...this.creds, resume: true });
        return;
      } catch (e) {
        if (e.message === 'proto') { this.intentional = true; this._status('failed', { reason: 'proto' }); return; }
        if (Date.now() - started > 90000) { this._status('failed', { reason: 'gaveup' }); return; }
      }
    }
  }
}

// Presents one stable interface to the game while the backend (server / offline) can change.
export class NetHub {
  constructor(LocalNet) { this.LocalNet = LocalNet; this.handlers = {}; this.backend = null; this.mode = 'none'; this.statusFns = []; this.last = { state: 'idle', ping: 0 }; }
  on(type, fn) { this.handlers[type] = fn; }
  onStatus(fn) { this.statusFns.push(fn); }
  get open() { return !!this.backend && this.backend.open; }
  get ping() { return this.backend && this.backend.ping || 0; }
  get hasOffline() { return !!this.LocalNet; }
  _wire(b) {
    b.on('*', (m) => {
      if (m.t === 'net') { this.last = { ...m, mode: this.mode }; for (const f of this.statusFns) f(this.last); }
      const h = this.handlers[m.t]; if (h) h(m);
      if (this.handlers['*']) this.handlers['*'](m);
    });
  }
  async useOnline(url, timeout = 5000) {
    if (this.backend && this.backend.close) this.backend.close();
    const b = new Net(); this.backend = b; this.mode = 'online'; this._wire(b);
    await b.connect(url, timeout);
  }
  useOffline() {
    if (this.backend && this.backend.close) this.backend.close();
    const b = new this.LocalNet(); this.backend = b; this.mode = 'offline'; this._wire(b); b.announce && b.announce();
  }
  login(creds) { this.backend.login ? this.backend.login(creds) : this.backend.send({ t: 'hello', ...creds }); }
  send(o) { return this.backend ? this.backend.send(o) : false; }
}
