import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { MODES } from '../shared/modes.js';
import * as db from './db.js';
import { Match, AWAY_MS } from './match.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;
const PROTO = 2; // bump when the wire protocol changes; clients compare it in the handshake
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const mounts = [['/shared/', path.join(root, 'shared')], ['/vendor/three/', path.join(root, 'node_modules', 'three')], ['/', path.join(root, 'client')]];

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/') url = '/index.html';
  if (url === '/health') { res.end('ok'); return; }
  for (const [prefix, dir] of mounts) {
    if (!url.startsWith(prefix)) continue;
    const file = path.normalize(path.join(dir, url.slice(prefix.length)));
    if (!file.startsWith(dir)) break;
    fs.readFile(file, (err, buf) => {
      if (err) { res.statusCode = 404; res.end('not found'); return; }
      res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.end(buf);
    });
    return;
  }
  res.statusCode = 404; res.end('not found');
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
const conns = new Set();
const queues = {}; for (const m of Object.keys(MODES)) queues[m] = [];
const rooms = new Map();
const away = new Map(); // player name -> { match, mp } for players who dropped out of a running match
let lobbyDirty = true;

class Conn {
  constructor(ws) { this.ws = ws; this.user = null; this.state = 'new'; this.match = null; this.mp = null; this.room = null; this.qMode = null; this.qSince = 0; this.rate = 0; this.lastSeen = Date.now(); this.kicked = false; }
  send(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  get status() { return this.state === 'match' ? 'im Kampf' : this.state === 'queue' ? 'Warteschlange' : this.room ? 'im Raum' : 'Lobby'; }
}
const pick = (mode, map) => (map && MODES[mode].maps.includes(map) ? map : MODES[mode].maps[Math.floor(Math.random() * MODES[mode].maps.length)]);

function leaveQueue(c) {
  if (c.qMode) { queues[c.qMode] = queues[c.qMode].filter((x) => x !== c); c.qMode = null; if (c.state === 'queue') c.state = 'lobby'; }
}
function leaveRoom(c) {
  const r = c.room; if (!r) return;
  c.room = null;
  if (r.host === c) { if (r.guest) { r.guest.room = null; r.guest.send({ t: 'room', closed: true }); } rooms.delete(r.code); }
  else { r.guest = null; pushRoom(r); }
}
function pushRoom(r) {
  const info = { t: 'room', code: r.code, mode: r.mode, map: r.map, host: r.host.user.name, guest: r.guest ? r.guest.user.name : null };
  r.host.send(info); if (r.guest) r.guest.send(info);
}
function lobbyPush() {
  const players = [...conns].filter((c) => c.user).map((c) => ({ name: c.user.name, status: c.status, elo: db.overall(c.user) }));
  const q = {}; for (const m of Object.keys(queues)) q[m] = queues[m].length;
  const msg = JSON.stringify({ t: 'lobby', players, q });
  for (const c of conns) if (c.user && c.ws.readyState === 1) c.ws.send(msg);
}
setInterval(() => { if (lobbyDirty) { lobbyDirty = false; lobbyPush(); } }, 1000);
const dirty = () => { lobbyDirty = true; };

function startMatch(opts) {
  const m = new Match({ matchEnded: (mm) => { for (const [k, v] of away) if (v.match === mm) away.delete(k); dirty(); } }, opts);
  dirty(); return m;
}
// matchmaking: widen elo window with waiting time
setInterval(() => {
  const now = Date.now();
  for (const mode of Object.keys(queues)) {
    const q = queues[mode];
    for (const c of q) c.send({ t: 'queue', mode, waited: Math.floor((now - c.qSince) / 1000), size: q.length });
    for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) {
      const a = q[i], b = q[j];
      const win = 100 + 30 * Math.max((now - a.qSince) / 1000, (now - b.qSince) / 1000);
      if (Math.abs(a.user.elo[mode] - b.user.elo[mode]) <= win) {
        queues[mode] = q.filter((x) => x !== a && x !== b); a.qMode = b.qMode = null;
        startMatch({ mode, map: pick(mode), ranked: true, players: [{ conn: a, user: a.user }, { conn: b, user: b.user }] });
        return;
      }
    }
  }
}, 1000);

// dead-connection detection: clients ping every few seconds; silent sockets are dropped
setInterval(() => { const now = Date.now(); for (const c of conns) { if (now - c.lastSeen > 30000) { c.ws.terminate(); continue; } try { c.ws.ping(); } catch { /* ignore */ } } }, 10000);

wss.on('connection', (ws) => {
  const c = new Conn(ws); conns.add(c);
  c.send({ t: 'hi', v: PROTO, online: conns.size, ts: Date.now() });
  ws.on('pong', () => { c.lastSeen = Date.now(); });
  const rateTimer = setInterval(() => { c.rate = 0; }, 1000);
  ws.on('message', (raw) => {
    c.lastSeen = Date.now();
    if (++c.rate > 150) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'ping') { c.send({ t: 'pong', ts: typeof m.ts === 'number' ? m.ts : 0, st: Date.now() }); return; }
    try { handle(c, m); } catch (e) { console.error('handler error', m.t, e); }
  });
  ws.on('close', () => {
    clearInterval(rateTimer); conns.delete(c);
    leaveQueue(c); leaveRoom(c);
    const mt = c.match;
    if (mt && c.user && !c.kicked && mt.detach(c)) away.set(c.user.name, { match: mt });
    else if (mt) mt.dispose(c);
    dirty();
  });
});

function handle(c, m) {
  if (m.t === 'hello') {
    if (c.user) return;
    const r = db.login(String(m.name || ''), String(m.token || '').slice(0, 64));
    if (!r.ok) { c.send({ t: 'err', msg: r.err, fatal: true }); return; }
    // same account already connected (e.g. a stale socket after a network drop): the newest login wins; a running match moves over
    let carry = null;
    for (const o of [...conns]) if (o !== c && o.user === r.player) {
      if (o.match && !o.match.over && o.match.detach(o)) carry = o.match;
      o.kicked = true; o.send({ t: 'kicked', msg: 'Du hast dich an anderer Stelle angemeldet.' }); leaveQueue(o); leaveRoom(o); conns.delete(o); o.user = null; o.ws.close(4000, 'replaced');
    }
    c.user = r.player; c.state = 'lobby'; setSkin(c, m);
    c.send({ t: 'welcome', profile: db.publicProfile(c.user), skin: c.user.skin, color: c.user.color, v: PROTO });
    const pend = away.get(c.user.name);
    const match = pend && !pend.match.over ? pend.match : carry;
    if (match) { const seat = match.parts.find((p) => p.away && p.user === c.user); if (seat && match.reattach(c, seat)) away.delete(c.user.name); }
    dirty(); return;
  }
  if (!c.user) return;
  if (c.match) { // in-match messages
    if (c.mp) c.match.onMsg(c.mp, m);
    return;
  }
  switch (m.t) {
    case 'skin': setSkin(c, m); break;
    case 'chat': {
      const text = String(m.text || '').slice(0, 120).trim(); if (!text) break;
      const msg = JSON.stringify({ t: 'chat', from: c.user.name, text });
      for (const o of conns) if (o.user && o.ws.readyState === 1) o.ws.send(msg);
      break;
    }
    case 'queue':
      if (!MODES[m.mode] || c.state !== 'lobby' || c.room) break;
      c.state = 'queue'; c.qMode = m.mode; c.qSince = Date.now(); queues[m.mode].push(c);
      c.send({ t: 'queue', mode: m.mode, waited: 0, size: queues[m.mode].length }); dirty(); break;
    case 'unq': leaveQueue(c); c.send({ t: 'queue', off: true }); dirty(); break;
    case 'rcreate': {
      if (c.state !== 'lobby' || c.room || !MODES[m.mode]) break;
      let code; do { code = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (rooms.has(code));
      const r = { code, host: c, guest: null, mode: m.mode, map: pick(m.mode, m.map) };
      rooms.set(code, r); c.room = r; pushRoom(r); dirty(); break;
    }
    case 'rjoin': {
      const r = rooms.get(String(m.code || '').toUpperCase());
      if (!r || r.guest || c.room || c.state !== 'lobby') { c.send({ t: 'err', msg: 'Raum nicht gefunden oder voll.' }); break; }
      r.guest = c; c.room = r; pushRoom(r); dirty(); break;
    }
    case 'rleave': leaveRoom(c); c.send({ t: 'room', closed: true }); dirty(); break;
    case 'rset': {
      const r = c.room; if (!r || r.host !== c || !MODES[m.mode]) break;
      r.mode = m.mode; r.map = pick(m.mode, m.map); pushRoom(r); break;
    }
    case 'rstart': {
      const r = c.room; if (!r || r.host !== c) break;
      if (!r.guest) { c.send({ t: 'err', msg: 'Warte auf einen zweiten Spieler.' }); break; }
      rooms.delete(r.code); c.room = r.guest.room = null;
      startMatch({ mode: r.mode, map: r.map, ranked: false, players: [{ conn: r.host, user: r.host.user }, { conn: r.guest, user: r.guest.user }] }); break;
    }
    case 'bot':
      if (c.state !== 'lobby' || c.room || !MODES[m.mode]) break;
      startMatch({ mode: m.mode, map: pick(m.mode, m.map), ranked: false, players: [{ conn: c, user: c.user }, { bot: ['easy', 'normal', 'hard'].includes(m.level) ? m.level : 'normal' }] }); break;
    case 'lb': if (m.mode === 'all' || MODES[m.mode]) c.send({ t: 'lb', mode: m.mode, rows: db.leaderboard(m.mode) }); break;
    case 'prof': { const p = db.get(String(m.name || '')); if (p) c.send({ t: 'prof', p: db.publicProfile(p) }); break; }
  }
}
function setSkin(c, m) {
  if (typeof m.skin === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]{20,40000}$/.test(m.skin)) c.user.skin = m.skin;
  else if (m.skin === null) c.user.skin = null;
  if (Number.isInteger(m.color) && m.color >= 0 && m.color < 8) c.user.color = m.color;
  db.touch();
}

server.listen(PORT, () => console.log(`Minecraft PvP server läuft auf http://localhost:${PORT}`));
const bye = () => { db.flush(); process.exit(0); };
process.on('SIGINT', bye); process.on('SIGTERM', bye);
