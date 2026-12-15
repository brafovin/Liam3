// In-browser "server": runs the real server Match logic locally against a bot (no network needed).
import { MODES } from '/shared/modes.js';
import * as db from './db-local.js';
import { Match } from '../../server/match.js';

export class LocalNet {
  constructor() { this.handlers = {}; this.open = true; this.user = null; this.conn = null; this.ping = 0; this.state = 'open'; }
  announce() { setTimeout(() => this.emit({ t: 'net', state: 'open', ping: 0, offline: true }), 0); }
  close() {}
  login(creds) { this.send({ t: 'hello', ...creds }); }
  on(t, fn) { this.handlers[t] = fn; }
  async connect() {}
  emit(m) { setTimeout(() => { const h = this.handlers[m.t]; if (h) h(m); if (this.handlers['*']) this.handlers['*'](m); }, 0); }
  send(m) {
    const c = this.conn;
    if (c && c.match) { if (c.mp) c.match.onMsg(c.mp, m); return; }
    switch (m.t) {
      case 'hello': {
        const r = db.login(m.name, m.token); if (!r.ok) return this.emit({ t: 'err', msg: r.err, fatal: true });
        this.user = r.player; this.user.skin = m.skin || null; this.user.color = m.color | 0;
        this.conn = { send: (o) => this.emit(o), match: null, mp: null, state: 'lobby' };
        this.emit({ t: 'welcome', profile: db.publicProfile(this.user) });
        this.emit({ t: 'lobby', players: [{ name: this.user.name, status: 'Lobby', elo: db.overall(this.user) }], q: {} });
        this.emit({ t: 'chat', from: 'System', text: 'Offline-Modus: Du kannst gegen Bots spielen. Multiplayer braucht den Node-Server (siehe README).' });
        break;
      }
      case 'bot': {
        if (!MODES[m.mode]) break; const mode = MODES[m.mode];
        const map = mode.maps[Math.floor(Math.random() * mode.maps.length)];
        new Match({ matchEnded: () => this.emit({ t: 'lobby', players: [{ name: this.user.name, status: 'Lobby', elo: db.overall(this.user) }], q: {} }) }, { mode: m.mode, map, ranked: false, players: [{ conn: this.conn, user: this.user }, { bot: ['easy', 'normal', 'hard'].includes(m.level) ? m.level : 'normal' }] });
        break;
      }
      case 'lb': this.emit({ t: 'lb', mode: m.mode, rows: db.leaderboard(m.mode) }); break;
      case 'prof': { const p = db.get(m.name); if (p) this.emit({ t: 'prof', p: db.publicProfile(p) }); break; }
      case 'chat': this.emit({ t: 'chat', from: this.user.name, text: String(m.text).slice(0, 120) }); break;
      case 'unq': this.emit({ t: 'queue', off: true }); break;
      case 'queue': case 'rcreate': case 'rjoin': this.emit({ t: 'err', msg: 'Online-Multiplayer ist nur mit dem Node-Server verfügbar (npm start). Hier: Gegen Bot üben.' }); break;
    }
  }
}
