import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODES } from '../shared/modes.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const file = path.join(dir, 'players.json');
let data = { players: {} };
try { fs.mkdirSync(dir, { recursive: true }); data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* fresh db */ }
let dirty = false;
setInterval(flush, 5000).unref();
export function flush() {
  if (!dirty) return;
  dirty = false;
  try { fs.writeFileSync(file + '.tmp', JSON.stringify(data)); fs.renameSync(file + '.tmp', file); } catch (e) { console.error('db save failed', e.message); }
}
process.on('exit', flush);

const key = (n) => n.toLowerCase();
export const validName = (n) => typeof n === 'string' && /^[A-Za-z0-9_]{3,16}$/.test(n);

function blank(name, token) {
  const elo = {}, stats = {};
  for (const m of Object.keys(MODES)) { elo[m] = 1000; stats[m] = { w: 0, l: 0, k: 0, d: 0 }; }
  return { name, token, created: Date.now(), elo, stats, streak: 0, best: 0, history: [], skin: null, color: 0 };
}
// returns {ok, player} or {ok:false, err}
export function login(name, token) {
  if (!validName(name)) return { ok: false, err: 'Name: 3-16 Zeichen (A-Z, 0-9, _)' };
  let p = data.players[key(name)];
  if (!p) { p = data.players[key(name)] = blank(name, token); dirty = true; }
  else if (p.token !== token) return { ok: false, err: 'Dieser Name gehört schon jemand anderem.' };
  for (const m of Object.keys(MODES)) { p.elo[m] ??= 1000; p.stats[m] ??= { w: 0, l: 0, k: 0, d: 0 }; }
  return { ok: true, player: p };
}
export const get = (name) => data.players[key(name)];
export function touch() { dirty = true; }
export function overall(p) {
  let sum = 0, n = 0;
  for (const m of Object.keys(MODES)) if (p.stats[m].w + p.stats[m].l > 0) { sum += p.elo[m]; n++; }
  return n ? Math.round(sum / n) : 1000;
}
export function totals(p) {
  let w = 0, l = 0, k = 0, d = 0;
  for (const s of Object.values(p.stats)) { w += s.w; l += s.l; k += s.k; d += s.d; }
  return { w, l, k, d, matches: w + l };
}
export function publicProfile(p) {
  return { name: p.name, elo: p.elo, stats: p.stats, overall: overall(p), totals: totals(p), streak: p.streak, best: p.best, history: p.history.slice(-10).reverse(), created: p.created };
}
export function leaderboard(mode, limit = 20) {
  const rows = Object.values(data.players).map((p) => {
    if (mode === 'all') { const t = totals(p); return { name: p.name, elo: overall(p), w: t.w, l: t.l, played: t.matches }; }
    const s = p.stats[mode]; return { name: p.name, elo: p.elo[mode], w: s.w, l: s.l, played: s.w + s.l };
  }).filter((r) => r.played > 0);
  rows.sort((a, b) => b.elo - a.elo || b.w - a.w);
  return rows.slice(0, limit);
}
export function recordResult(p, mode, won, delta, oppName) {
  const s = p.stats[mode];
  if (won) { s.w++; p.streak = Math.max(0, p.streak) + 1; p.best = Math.max(p.best, p.streak); } else { s.l++; p.streak = 0; }
  p.elo[mode] = Math.max(0, p.elo[mode] + delta);
  p.history.push({ opp: oppName, mode, won, delta, t: Date.now() });
  if (p.history.length > 30) p.history.shift();
  dirty = true;
}
export function addKD(p, mode, kill) { if (kill) p.stats[mode].k++; else p.stats[mode].d++; dirty = true; }
