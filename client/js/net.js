export class Net {
  constructor() { this.ws = null; this.handlers = {}; this.ping = 0; this.open = false; this.queue = []; }
  on(type, fn) { this.handlers[type] = fn; }
  connect() {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = this.ws = new WebSocket(`${proto}://${location.host}`);
      ws.onopen = () => { this.open = true; resolve(); };
      ws.onerror = () => reject(new Error('Verbindung fehlgeschlagen'));
      ws.onclose = () => { this.open = false; if (this.handlers.close) this.handlers.close(); };
      ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } const h = this.handlers[m.t]; if (h) h(m); if (this.handlers['*']) this.handlers['*'](m); };
    });
  }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
}
