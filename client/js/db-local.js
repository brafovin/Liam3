// Browser replacement for server/db.js (localStorage) – used by the standalone build.
import { MODES } from '/shared/modes.js';
let data = { players: {} };
try { data = JSON.parse(localStorage.getItem('bd_localdb') || '{"players":{}}'); } catch { /* fresh */ }
const save = () => { try { localStorage.setItem('bd_localdb', JSON.stringify(data)); } catch { /* ignore */ } };
const key = (n) => n.toLowerCase();
export const validName = (n) => /^[A-Za-z0-9_]{3,16}$/.test(n);
export function login(name, token) {
  if (!validName(name)) return { ok: false, err: 'Name: 3-16 Zeichen' };
  let p = data.players[key(name)];
  if (!p) { const elo = {}, stats = {}; for (const m of Object.keys(MODES)) { elo[m] = 1000; stats[m] = { w: 0, l: 0, k: 0, d: 0 }; } p = data.players[key(name)] = { name, token, elo, stats, streak: 0, best: 0, history: [], skin: null, color: 0, created: Date.now() }; save(); }
  return { ok: true, player: p };
}
export const get = (n) => data.players[key(n)];
export const touch = save;
export function overall(p) { let s = 0, n = 0; for (const m of Object.keys(MODES)) if (p.stats[m].w + p.stats[m].l > 0) { s += p.elo[m]; n++; } return n ? Math.round(s / n) : 1000; }
export function totals(p) { let w = 0, l = 0, k = 0, d = 0; for (const s of Object.values(p.stats)) { w += s.w; l += s.l; k += s.k; d += s.d; } return { w, l, k, d, matches: w + l }; }
export const publicProfile = (p) => ({ name: p.name, elo: p.elo, stats: p.stats, overall: overall(p), totals: totals(p), streak: p.streak, best: p.best, history: p.history.slice(-10).reverse(), created: p.created });
export function leaderboard(mode) {
  const rows = Object.values(data.players).map((p) => { if (mode === 'all') { const t = totals(p); return { name: p.name, elo: overall(p), w: t.w, l: t.l, played: t.matches }; } const s = p.stats[mode]; return { name: p.name, elo: p.elo[mode], w: s.w, l: s.l, played: s.w + s.l }; }).filter((r) => r.played > 0);
  return rows.sort((a, b) => b.elo - a.elo).slice(0, 20);
}
export function recordResult(p, mode, won, delta, opp) { const s = p.stats[mode]; if (won) { s.w++; p.streak++; p.best = Math.max(p.best, p.streak); } else { s.l++; p.streak = 0; } p.elo[mode] = Math.max(0, p.elo[mode] + delta); p.history.push({ opp, mode, won, delta, t: Date.now() }); save(); }
export function addKD(p, mode, kill) { p.stats[mode][kill ? 'k' : 'd']++; save(); }
export const flush = save;
