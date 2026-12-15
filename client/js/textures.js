import * as THREE from 'three';
import { BLOCKS } from '/shared/blocks.js';
import { ITEMS } from '/shared/items.js';

const TS = 16;
const clamp = (v) => Math.max(0, Math.min(255, v | 0));
export function hrand(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const J = (c, a, r) => [clamp(c[0] + (r - 0.5) * a), clamp(c[1] + (r - 0.5) * a), clamp(c[2] + (r - 0.5) * a), 255];
const wool = (c) => (x, y, r) => J(c, 14, r);
const GEN = {
  grass_top: (x, y, r) => { const b = hrand(x >> 1, y >> 1, 4), bl = hrand(x, y, 6) < 0.18; return J([bl ? 118 : 84 + b * 22, bl ? 184 : 150 + b * 18, bl ? 64 : 50 + b * 8], 22, r); },
  dirt: (x, y, r) => (r < 0.07 ? J([96, 68, 46], 10, r) : J([134, 96, 67], 26, r)),
  grass_side: (x, y, r) => (y < 3 || (y < 5 && hrand(x, 7, 2) < 0.5) ? J([92, 158, 56], 36, r) : GEN.dirt(x, y, r)),
  stone: (x, y, r) => { const b = hrand(x >> 2, y >> 2, 3); const crack = (x + y * 3) % 11 === 0 && hrand(x, y, 9) < 0.55; return crack ? J([92, 92, 92], 8, r) : r < 0.1 ? J([100, 100, 100], 10, r) : J([116 + b * 24, 116 + b * 24, 118 + b * 24], 18, r); },
  cobble: (x, y, r) => { const off = (Math.floor(y / 5) % 2) * 2, cx = Math.floor((x + off) / 5), cy = Math.floor(y / 5); const sh = hrand(cx, cy, 3); if ((x + off) % 5 === 0 || y % 5 === 0) return J([70, 70, 70], 10, r); return J([100 + sh * 50, 100 + sh * 50, 100 + sh * 50], 14, r); },
  planks: (x, y, r) => { const b = Math.floor(y / 4); if (y % 4 === 3) return J([110, 85, 46], 8, r); const e = b % 2 ? 4 : 11; if (x === e && y % 4 !== 3) return J([116, 90, 50], 8, r); return J([160 + hrand(b, 1) * 14, 128 + hrand(b, 1) * 10, 74], 14, r); },
  log_side: (x, y, r) => J([104 - hrand(x, 0, 5) * 26, 83 - hrand(x, 0, 5) * 20, 52 - hrand(x, 0, 5) * 12], 16, r),
  log_top: (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); if (d > 6.5) return J([104, 83, 52], 14, r); return Math.floor(d) % 2 ? J([172, 138, 86], 12, r) : J([150, 118, 70], 12, r); },
  leaves: (x, y, r) => { const cl = hrand(x >> 1, y >> 1, 12); const c = J([40 + cl * 36, 106 + cl * 40, 34 + cl * 10], 36, hrand(x, y, 9)); if (hrand(x, y, 4) < 0.09) c[3] = 0; return c; },
  sand: (x, y, r) => J([219, 207, 142], 16, r),
  obsidian: (x, y, r) => (r > 0.92 ? J([70, 34, 110], 20, r) : J([22, 16, 34], 12, r)),
  bedrock: (x, y, r) => { const b = hrand(x >> 1, y >> 1, 8); return J([48 + b * 50, 48 + b * 50, 48 + b * 50], 24, r); },
  stonebrick: (x, y, r) => { if (y % 8 === 7 || (x + (y >= 8 ? 4 : 0)) % 8 === 7) return J([84, 84, 84], 10, r); return J([128, 128, 128], 14, r); },
  wool_w: wool([233, 233, 233]), wool_r: wool([160, 39, 34]), wool_b: wool([53, 57, 157]), wool_k: wool([28, 24, 24]), wool_y: wool([248, 197, 39]), wool_g: wool([84, 109, 27]),
  glass: (x, y, r) => { const e = x === 0 || y === 0 || x === 15 || y === 15; if (e) return [200, 232, 242, 255]; if ((x === 2 && y > 1 && y < 6) || (y === 2 && x > 1 && x < 6)) return [255, 255, 255, 255]; return [200, 230, 240, 0]; },
  endstone: (x, y, r) => (r < 0.1 ? J([190, 188, 120], 10, r) : J([221, 223, 165], 18, r)),
  netherrack: (x, y, r) => J([111, 54, 52], 40, r),
  quartz_side: (x, y, r) => (x === 0 ? J([205, 200, 192], 6, r) : J([237, 231, 224], 8, r)),
  quartz_top: (x, y, r) => (x === 0 || y === 0 || x === 15 || y === 15 ? J([210, 204, 196], 6, r) : J([240, 235, 228], 6, r)),
  gold: (x, y, r) => (x < 1 || y < 1 || x > 14 || y > 14 ? J([215, 180, 40], 10, r) : J([250 - y * 2, 238 - y * 2, 80 + (x === y ? 60 : 0)], 14, r)),
  sandstone: (x, y, r) => (y === 2 || y === 13 ? J([190, 175, 120], 8, r) : J([216, 203, 155], 12, r)),
  sandstone_top: (x, y, r) => J([219, 207, 142], 14, r),
  water: (x, y, r) => { const w1 = hrand(x >> 1, y >> 1, 21), s = Math.sin((x + y * 0.6) * 0.9) * 8; return J([44 + w1 * 18 + s * 0.4, 98 + w1 * 24 + s, 186 + w1 * 26 + s], 10, r); },
  snow: (x, y, r) => J([238 - (hrand(x >> 1, y >> 1, 5) * 10), 243 - (hrand(x >> 1, y >> 1, 5) * 8), 250], 8, r),
};
const NAMES = [...new Set(BLOCKS.filter(Boolean).flatMap((b) => (Array.isArray(b.tex) ? b.tex : [b.tex])))];
export const ATLAS_COLS = 8;
export const tileIndex = Object.fromEntries(NAMES.map((n, i) => [n, i]));

function tileCanvas(name) {
  const c = document.createElement('canvas'); c.width = c.height = TS;
  const g = c.getContext('2d'); const img = g.createImageData(TS, TS);
  const fn = GEN[name];
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const px = fn(x, y, hrand(x, y, name.length * 7 + name.charCodeAt(0))); const o = (y * TS + x) * 4; img.data[o] = px[0]; img.data[o + 1] = px[1]; img.data[o + 2] = px[2]; img.data[o + 3] = px[3]; }
  g.putImageData(img, 0, 0); return c;
}
export const tileCanvases = {};
for (const n of NAMES) tileCanvases[n] = tileCanvas(n);
// ---------- HD (64px) block textures: smooth upscale + procedural micro detail + normal map ----------
const HD = 64;
const sstep = (t) => t * t * (3 - 2 * t);
// tileable value noise: perU / perV lattice cells across the tile
function tn(u, v, perU, perV, s) {
  const x = u * perU, y = v * perV, x0 = Math.floor(x), y0 = Math.floor(y), fx = sstep(x - x0), fy = sstep(y - y0);
  const h = (a, b) => hrand(((a % perU) + perU) % perU, ((b % perV) + perV) % perV, s);
  const a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fb = (u, v, per, s, anis = 1) => 0.55 * tn(u, v, per, Math.max(1, Math.round(per * anis)), s) + 0.3 * tn(u, v, per * 2, Math.max(1, Math.round(per * 2 * anis)), s + 1) + 0.15 * tn(u, v, per * 4, Math.max(1, Math.round(per * 4 * anis)), s + 2);
const STONEISH = new Set(['stone', 'cobble', 'stonebrick', 'obsidian', 'endstone', 'netherrack', 'bedrock', 'sandstone', 'sandstone_top']);
function detail(name, u, v, s) { // returns [brightness multiplier, height]
  let m = 1 + (fb(u, v, 6, s) - 0.5) * 0.34, ht = fb(u, v, 8, s + 3);
  if (name.startsWith('grass')) { const st = tn(u, v, 24, 6, s + 4); m *= 0.82 + st * 0.4; ht = st * 0.8 + ht * 0.2; }
  else if (name === 'planks') { const g = fb(u, v, 3, s + 5, 14); m *= 0.78 + g * 0.5; ht = g; if (tn(u, v, 3, 3, s + 9) > 0.93) { m *= 0.7; } }
  else if (name === 'log_side') { const g = fb(u, v, 16, s + 6, 0.12); m *= 0.7 + g * 0.6; ht = g; }
  else if (name === 'log_top') { const r = Math.sin(Math.hypot(u - 0.5, v - 0.5) * 70 + fb(u, v, 4, s) * 4); m *= 0.88 + r * 0.1; ht = 0.5 + r * 0.25; }
  else if (name === 'dirt') { const p = tn(u, v, 12, 12, s + 7); if (p > 0.74) { m *= 1.25; ht += 0.35; } m *= 0.92 + fb(u, v, 18, s + 8) * 0.2; }
  else if (name === 'sand') { m *= 0.94 + fb(u, v, 32, s) * 0.14; ht = fb(u, v, 20, s + 2) * 0.5; }
  else if (STONEISH.has(name)) { const r = Math.abs(tn(u, v, 5, 5, s + 3) - 0.5) * 2, r2 = Math.abs(tn(u, v, 11, 11, s + 4) - 0.5) * 2; const crack = Math.min(r < 0.07 ? 1 - r / 0.07 : 0, 1) * 0.55 + (r2 < 0.05 ? 0.25 : 0); m *= 1 - crack; ht -= crack; }
  else if (name.startsWith('wool')) { const wv = Math.sin(u * 128) * Math.sin(v * 128); m *= 0.93 + wv * 0.07; ht = 0.5 + wv * 0.4; }
  else if (name === 'snow') { m *= 0.97 + fb(u, v, 14, s) * 0.06; ht = fb(u, v, 12, s) * 0.5; }
  else if (name === 'water') { ht = 0.5; }
  return [m, ht];
}
export const hdCanvases = {}, hdNormals = {};
function hdTile(name) {
  const c = document.createElement('canvas'); c.width = c.height = HD; const g = c.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(tileCanvases[name], 0, 0, HD, HD);
  const img = g.getImageData(0, 0, HD, HD), d = img.data, hmap = new Float32Array(HD * HD), seed = name.length * 13 + name.charCodeAt(0);
  for (let y = 0; y < HD; y++) for (let x = 0; x < HD; x++) {
    const u = x / HD, v = y / HD, o = (y * HD + x) * 4, [m, ht] = detail(name, u, v, seed), gr = 0.96 + hrand(x, y, seed) * 0.08;
    d[o] = clamp(d[o] * m * gr); d[o + 1] = clamp(d[o + 1] * m * gr); d[o + 2] = clamp(d[o + 2] * m * gr);
    hmap[y * HD + x] = ht + (d[o] + d[o + 1] + d[o + 2]) / 765 * 0.6;
  }
  g.putImageData(img, 0, 0);
  const n = document.createElement('canvas'); n.width = n.height = HD; const ng = n.getContext('2d'), nimg = ng.createImageData(HD, HD), K = name === 'water' || name === 'glass' ? 0 : 2.4;
  const H = (x, y) => hmap[((y + HD) % HD) * HD + ((x + HD) % HD)];
  for (let y = 0; y < HD; y++) for (let x = 0; x < HD; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * K, dy = (H(x, y + 1) - H(x, y - 1)) * K, l = Math.hypot(dx, dy, 1), o = (y * HD + x) * 4;
    nimg.data[o] = (-dx / l * 0.5 + 0.5) * 255; nimg.data[o + 1] = (dy / l * 0.5 + 0.5) * 255; nimg.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; nimg.data[o + 3] = 255;
  }
  ng.putImageData(nimg, 0, 0); hdNormals[name] = n; return c;
}
export function buildAtlas() {
  const rows = Math.ceil(NAMES.length / ATLAS_COLS), W = ATLAS_COLS * HD, Hh = rows * HD;
  const c = document.createElement('canvas'); c.width = W; c.height = Hh; const n = document.createElement('canvas'); n.width = W; n.height = Hh;
  const g = c.getContext('2d'), ng = n.getContext('2d');
  NAMES.forEach((nm, i) => { hdCanvases[nm] = hdTile(nm); const x = (i % ATLAS_COLS) * HD, y = Math.floor(i / ATLAS_COLS) * HD; g.drawImage(hdCanvases[nm], x, y); ng.drawImage(hdNormals[nm], x, y); });
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { texture: mk(c, true), normal: mk(n, false), rows };
}
// uv rect (u0,v0,u1,v1) for tile name, v up
export function tileUV(name, rows) {
  const i = tileIndex[name], cx = i % ATLAS_COLS, cy = Math.floor(i / ATLAS_COLS), e = 0.0016;
  return [cx / ATLAS_COLS + e, 1 - (cy + 1) / rows + e, (cx + 1) / ATLAS_COLS - e, 1 - cy / rows - e];
}
export function faceTile(id, face) { // face: 0 top 1 bottom 2 side
  const t = BLOCKS[id].tex; return Array.isArray(t) ? t[face] : t;
}

// ---------- crack overlay ----------
export function crackTextures() {
  const out = [];
  for (let s = 0; s < 10; s++) {
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); const img = g.createImageData(16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const r = hrand(x, y, 77), cx = Math.abs(x - 7.5 + (hrand(y, 3, 1) - 0.5) * 4), on = (hrand(x, y, 5) < (s + 1) * 0.055) && (cx < 2 + s * 0.6 || hrand(x, y, 6) < 0.3);
      const o = (y * 16 + x) * 4; if (on) { img.data[o] = img.data[o + 1] = img.data[o + 2] = 10; img.data[o + 3] = 200 - r * 40; }
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; out.push(t);
  }
  return out;
}

// ---------- item / block icons ----------
const iconCache = {};
const C = (h) => h;
function pxCanvas(n = 16) { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; }
function P(g, x, y, col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
function line(g, x0, y0, x1, y1, col) { const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy; for (;;) { P(g, x0, y0, col); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } } }
function disc16(g, cx, cy, r, col) { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) P(g, x, y, col); }
function swordIcon(g, [main, edge, hi]) {
  for (let i = 0; i < 9; i++) { const x = 5 + i, y = 10 - i; P(g, x, y, main); P(g, x + 1, y, edge); P(g, x, y - 1, hi); }
  P(g, 13, 1, hi); P(g, 14, 1, edge);
  line(g, 3, 9, 7, 13, '#5b3a1a'); line(g, 4, 9, 7, 12, '#7a5028');
  line(g, 2, 14, 5, 11, '#6a4a28'); P(g, 1, 14, '#3a2510'); P(g, 2, 15, '#3a2510');
}
function axeIcon(g, [main, edge, hi]) {
  line(g, 3, 14, 11, 6, '#6a4a28'); line(g, 4, 14, 12, 6, '#7a5a30');
  const head = [[9, 2], [10, 2], [11, 2], [8, 3], [9, 3], [10, 3], [11, 3], [12, 3], [8, 4], [9, 4], [10, 4], [11, 4], [12, 4], [13, 4], [9, 5], [10, 5], [11, 5], [12, 5], [13, 5], [10, 6], [11, 6], [12, 6]];
  for (const [x, y] of head) P(g, x, y, (x + y) % 3 === 0 ? hi : main);
  for (const [x, y] of head) if (!head.some(([a, b]) => a === x - 1 && b === y)) P(g, x, y, edge);
}
const ICONS = {
  diamond_sword: (g) => swordIcon(g, ['#33ebcb', '#1d9a9b', '#c8fff6']),
  iron_sword: (g) => swordIcon(g, ['#d8d8d8', '#8f8f8f', '#ffffff']),
  diamond_axe: (g) => axeIcon(g, ['#33ebcb', '#1d9a9b', '#c8fff6']),
  bow: (g) => { const pts = [[10, 1], [11, 2], [12, 3], [12, 4], [13, 5], [13, 6], [13, 7], [13, 8], [13, 9], [12, 10], [12, 11], [11, 12], [10, 13]]; for (const [x, y] of pts) { P(g, x, y, '#6a4a28'); P(g, x - 1, y, '#8a6a3f'); } line(g, 9, 2, 9, 12, '#e8e8e8'); P(g, 9, 1, '#6a4a28'); P(g, 9, 13, '#6a4a28'); },
  arrow: (g) => { line(g, 3, 12, 12, 3, '#8a6a3f'); line(g, 4, 12, 12, 4, '#6a4a28'); for (const [x, y] of [[13, 2], [12, 2], [13, 3], [14, 1], [12, 3]]) P(g, x, y, '#9a9a9a'); for (const [x, y] of [[2, 13], [3, 13], [2, 12], [1, 14], [3, 14], [1, 13], [2, 14]]) P(g, x, y, '#ececec'); },
  gapple: (g) => { disc16(g, 8, 9, 5, '#b8860b'); disc16(g, 8, 9, 4, '#f4d03f'); P(g, 6, 7, '#fff7b0'); P(g, 7, 6, '#fff7b0'); P(g, 6, 8, '#fff7b0'); P(g, 10, 12, '#d4a017'); P(g, 11, 11, '#d4a017'); line(g, 8, 3, 8, 5, '#5b3a1a'); P(g, 9, 3, '#3fa13a'); P(g, 10, 2, '#3fa13a'); P(g, 9, 2, '#3fa13a'); },
  pot_health: (g) => potIcon(g, '#e0303a', '#ff8088'),
  pot_speed: (g) => potIcon(g, '#6ad0e8', '#d0f6ff'),
  pearl: (g) => { disc16(g, 8, 8, 6, '#0b3d33'); disc16(g, 8, 8, 5, '#12604f'); disc16(g, 8, 8, 3, '#1b8f77'); P(g, 6, 5, '#9af5d8'); P(g, 5, 6, '#6ad8b8'); P(g, 7, 5, '#6ad8b8'); P(g, 9, 9, '#0b3d33'); P(g, 10, 9, '#0b3d33'); },
  crystal: (g) => { const rows = [[7, 8], [6, 9], [5, 10], [4, 11], [3, 12], [4, 11], [5, 10], [6, 9], [7, 8]]; rows.forEach(([a, b], i) => { for (let x = a; x <= b; x++) P(g, x, 3 + i, (x + i) % 4 === 0 ? '#ffe6ff' : i < 4 ? '#ff8cf0' : '#b84bb8'); }); P(g, 7, 6, '#ffffff'); line(g, 4, 13, 11, 13, '#2a1a2a'); line(g, 3, 14, 12, 14, '#4a3a4a'); },
  totem: (g) => { for (let y = 2; y <= 14; y++) for (let x = 4; x <= 11; x++) { const head = y <= 6, arms = y >= 7 && y <= 9, body = y >= 7 && x >= 6 && x <= 9; if ((head && x >= 5 && x <= 10) || (arms && x >= 4 && x <= 11) || (body && y <= 14)) P(g, x, y, (x + y) % 5 === 0 ? '#ffe86a' : '#d8a928'); } P(g, 6, 4, '#2c8f3c'); P(g, 9, 4, '#2c8f3c'); P(g, 7, 6, '#8a5a1a'); P(g, 8, 6, '#8a5a1a'); line(g, 5, 2, 10, 2, '#8a5a1a'); },
  boxing: (g) => { disc16(g, 8, 8, 6, '#a01a1a'); disc16(g, 8, 8, 5, '#d83030'); line(g, 4, 12, 11, 12, '#ececec'); P(g, 6, 6, '#ff9090'); P(g, 7, 6, '#ff9090'); },
  sumo: (g) => { for (let y = 3; y < 13; y++) for (let x = 2; x < 14; x++) if ((x - 8) ** 2 / 36 + (y - 8) ** 2 / 20 <= 1) P(g, x, y, ((x >> 1) + (y >> 1)) % 2 ? '#ececec' : '#c04040'); },
};
function potIcon(g, col, hi) {
  disc16(g, 8, 10, 5, '#8a8a99'); disc16(g, 8, 10, 4, col); P(g, 6, 8, hi); P(g, 6, 9, hi); P(g, 7, 8, hi);
  for (let y = 3; y <= 5; y++) { P(g, 7, y, '#a8a8b8'); P(g, 8, y, '#a8a8b8'); } P(g, 6, 5, '#a8a8b8'); P(g, 9, 5, '#a8a8b8');
  P(g, 7, 2, '#8b5a2b'); P(g, 8, 2, '#8b5a2b'); P(g, 7, 1, '#6a4a28'); P(g, 8, 1, '#6a4a28');
}

// ---------- detailed 32x32 weapon icons (rotated-axis shapes with shading) ----------
const PAL = {
  diamond: { hi: '#d9fff9', main: '#4aedd5', dark: '#1ba8a2', edge: '#0f6f7a', out: '#06222b' },
  iron: { hi: '#ffffff', main: '#e0e0e0', dark: '#9d9da5', edge: '#6a6a72', out: '#1b1b20' },
};
function shape32(fn, out) {
  const [c, g] = pxCanvas(32), m = new Array(1024).fill(null);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) m[y * 32 + x] = fn((x + (31 - y)) / Math.SQRT2, (x - (31 - y)) / Math.SQRT2, x, y);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const v = m[y * 32 + x]; if (v) { P(g, x, y, v); continue; }
    const nb = (dx, dy) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < 32 && Y < 32 && m[Y * 32 + X]; };
    if (nb(1, 0) || nb(-1, 0) || nb(0, 1) || nb(0, -1) || nb(1, 1) || nb(-1, -1) || nb(1, -1) || nb(-1, 1)) P(g, x, y, out);
  }
  return c;
}
const handle = (a, ab) => (a >= 5 && a < 13 && ab < 1.7 ? (Math.floor(a) % 3 === 0 ? '#3d2511' : '#6e4726') : null);
function bigSword(pal) {
  return shape32((a, b) => {
    const ab = Math.abs(b);
    if (a >= 1.5 && a < 5 && ab < 2.6) return a < 2.6 ? '#8a6a14' : '#e6c34a';
    const h = handle(a, ab); if (h) return h;
    if (a >= 13 && a < 16 && ab < 7) return ab > 5.6 ? '#9c7d1a' : (a < 14.2 ? '#fbe27a' : '#d1aa2e');
    if (a >= 16 && a < 44) { const hw = a > 38 ? 3.7 * (44 - a) / 6 : 3.7; if (ab < hw) return ab < 0.9 ? pal.hi : b < 0 ? pal.main : pal.dark; if (ab < hw + 0.7 && a < 38) return b < 0 ? pal.hi : pal.edge; }
    return null;
  }, pal.out);
}
function bigAxe(pal) {
  return shape32((a, b) => {
    const ab = Math.abs(b), bb = -b;
    if (a >= 2 && a < 41 && ab < 1.6) return Math.floor(a) % 4 === 0 ? '#3d2511' : '#7a5230';
    if (a >= 2 && a < 4.5 && ab < 2.3) return '#4a2f14';
    if (a >= 26 && a < 41) { const t = (a - 33.5) / 7.5, H = 9 * Math.sqrt(Math.max(0, 1 - t * t)) + 1; if (bb > 1.1 && bb < H) return bb > H - 2 ? pal.hi : bb > H * 0.45 ? pal.main : pal.dark; if (bb >= H && bb < H + 0.8) return pal.edge; }
    if (a >= 36 && a < 41.5 && b > 1 && b < 3) return pal.dark;
    return null;
  }, pal.out);
}
function bigBow() {
  const [c, g] = pxCanvas(32), cx = -5, cy = 16, R = 21, pts = [];
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const d = Math.hypot(x - cx, y - cy), ang = Math.atan2(y - cy, x - cx);
    if (Math.abs(ang) < 1.0 && Math.abs(d - R) < 1.9 - Math.abs(ang) * 0.9) pts.push([x, y, d - R]);
  }
  for (const [x, y, k] of pts) P(g, x, y, k < -0.6 ? '#a8794a' : k > 0.6 ? '#4f3118' : '#7a5230');
  for (let y = 13; y <= 19; y++) for (let x = 14; x <= 19; x++) if (pts.some(([px, py]) => px === x && py === y)) P(g, x, y, (y % 2) ? '#c9c2ae' : '#8a8472');
  const top = pts.reduce((a, p) => (p[1] < a[1] ? p : a)), bot = pts.reduce((a, p) => (p[1] > a[1] ? p : a));
  line(g, top[0], top[1], bot[0], bot[1], '#f0f0f0');
  const o = pxCanvas(32); const og = o[1];
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const px = g.getImageData(x, y, 1, 1).data; if (px[3]) og.drawImage(c, x, y, 1, 1, x, y, 1, 1); }
  // outline
  const d = g.getImageData(0, 0, 32, 32).data, f = (x, y) => x >= 0 && y >= 0 && x < 32 && y < 32 && d[(y * 32 + x) * 4 + 3] > 0;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (!f(x, y) && (f(x + 1, y) || f(x - 1, y) || f(x, y + 1) || f(x, y - 1))) P(og, x, y, '#1e130a');
  return o[0];
}
function bigArrow() {
  return shape32((a, b) => {
    const ab = Math.abs(b);
    if (a >= 5 && a < 39 && ab < 0.95) return b < 0 ? '#b08850' : '#7a5a30';
    if (a >= 38 && a < 45) { const hw = 3 * (45 - a) / 7; if (ab < hw) return b < 0 ? '#e6e6ea' : '#8e8e96'; }
    if (a >= 3 && a < 12) { const w = 0.5 + (12 - a) * 0.45; if (ab < w && ab > 0.6) return (Math.floor(a) % 2) ? '#f2f2f2' : '#d8423c'; }
    return null;
  }, '#1b1208');
}
const BIG = { diamond_sword: () => bigSword(PAL.diamond), iron_sword: () => bigSword(PAL.iron), diamond_axe: () => bigAxe(PAL.diamond), bow: bigBow, arrow: bigArrow };

// ---------- armor piece icons ----------
const ARMOR_BM = {
  helmet: ['................', '................', '....XXXXXXXX....', '...XXXXXXXXXX...', '...XXXXXXXXXX...', '...XXXXXXXXXX...', '...XXX....XXX...', '...XX......XX...', '...XX......XX...', '................'],
  chest: ['................', '..XXXX....XXXX..', '.XXXXXX..XXXXXX.', '.XXXXXXXXXXXXXX.', '.XXXXXXXXXXXXXX.', '..XXXXXXXXXXXX..', '..XXXXXXXXXXXX..', '..XXXXXXXXXXXX..', '..XXXXXXXXXXXX..', '..XXXXXXXXXXXX..', '................'],
  legs: ['................', '..XXXXXXXXXXXX..', '..XXXXXXXXXXXX..', '..XXXXXXXXXXXX..', '..XXXX....XXXX..', '..XXXX....XXXX..', '..XXXX....XXXX..', '..XXXX....XXXX..', '..XXXX....XXXX..', '................'],
  boots: ['................', '................', '................', '...XXXX..XXXX...', '...XXXX..XXXX...', '...XXXX..XXXX...', '..XXXXX..XXXXX..', '..XXXXX..XXXXX..', '................'],
};
const ARMOR_COL = { diamond: ['#d9fff9', '#47ecd4', '#1ba8a2', '#06222b'], iron: ['#ffffff', '#d8d8d8', '#8f8f98', '#1b1b20'], leather: ['#d9a37a', '#a0643c', '#6b3f22', '#2a160a'] };
export function armorIcon(piece, mat) {
  const k = 'ar' + piece + mat; if (iconCache[k]) return iconCache[k];
  const [c, g] = pxCanvas(16), bm = ARMOR_BM[piece], col = ARMOR_COL[mat] || ARMOR_COL.iron, oy = Math.floor((16 - bm.length) / 2);
  const on = (x, y) => y >= 0 && y < bm.length && x >= 0 && x < 16 && bm[y][x] === 'X';
  for (let y = -1; y <= bm.length; y++) for (let x = -1; x < 17; x++) {
    if (on(x, y)) P(g, x, y + oy, (y + x) % 5 === 0 ? col[0] : !on(x, y + 1) || !on(x + 1, y) ? col[2] : col[1]);
    else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) P(g, x, y + oy, col[3]);
  }
  return (iconCache[k] = c);
}

export function blockIcon(id, atlasRows) {
  const [c, g] = pxCanvas(32); g.imageSmoothingEnabled = false;
  const draw = (name, m, shade) => {
    g.save(); g.setTransform(...m); g.drawImage(tileCanvases[name], 0, 0); g.restore();
    if (shade) { g.save(); g.setTransform(...m); g.fillStyle = `rgba(0,0,0,${shade})`; g.fillRect(0, 0, 16, 16); g.restore(); }
  };
  draw(faceTile(id, 0), [14 / 16, 7 / 16, -14 / 16, 7 / 16, 16, 2], 0);
  draw(faceTile(id, 2), [14 / 16, 7 / 16, 0, 14 / 16, 2, 9], 0.25);
  draw(faceTile(id, 2), [14 / 16, -7 / 16, 0, 14 / 16, 16, 16], 0.45);
  return c;
}
export function itemIcon(id) {
  if (iconCache[id]) return iconCache[id];
  const it = ITEMS[id]; let c;
  if (it && it.t === 'block') c = blockIcon(it.b);
  else if (BIG[id]) c = BIG[id]();
  else { const [cv, g] = pxCanvas(16); (ICONS[id] || (() => {}))(g); c = cv; }
  iconCache[id] = c; return c;
}

// ---------- HUD bitmaps ----------
const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const FOOD = ['....XXX.', '...XXXXX', '..XXXXXX', '.XXXXXXX', 'XXXXXXX.', 'XXXXXX..', '.XXX....', 'X.X.....'];
const ARMOR = ['XX...XX', 'XXX.XXX', 'XXXXXXX', '.XXXXX.', '.XXXXX.', '.XXXXX.', '..XXX..'];
function bit(rows, fill, outline, hi, clipLeft = 0, clipRight = 99) {
  const h = rows.length, w = rows[0].length, [c, g] = pxCanvas(w + 2); c.height = h + 2;
  const on = (x, y) => y >= 0 && y < h && x >= 0 && x < w && rows[y][x] === 'X';
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
    if (on(x, y)) { if (x < clipLeft || x >= clipRight) continue; P(g, x + 1, y + 1, fill); }
    else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) P(g, x + 1, y + 1, outline);
  }
  if (hi) P(g, 2, 2, hi);
  return c;
}
export function hudIcon(kind, state) { // state: 'full'|'half'|'empty'
  const k = kind + state; if (iconCache[k]) return iconCache[k];
  let c;
  if (kind === 'heart') {
    const fill = '#e11a1a', out = '#2a0000';
    if (state === 'empty') c = bit(HEART, '#2b2b2b', '#000');
    else { c = bit(HEART, '#2b2b2b', '#000'); const f = bit(HEART, fill, out, '#ff9a9a', 0, state === 'half' ? 3.6 : 99); c.getContext('2d').drawImage(f, 0, 0); }
  } else if (kind === 'abs') { c = bit(HEART, '#2b2b2b', '#000'); const f = bit(HEART, '#f0c000', '#4a3a00', '#fff2a0', 0, state === 'half' ? 3.6 : 99); c.getContext('2d').drawImage(f, 0, 0); }
  else if (kind === 'food') {
    c = bit(FOOD, '#2b2b2b', '#000');
    if (state !== 'empty') { const f = bit(FOOD, '#b0612a', '#3a1a00', '#ffd09a', state === 'half' ? 3 : 0, 99); c.getContext('2d').drawImage(f, 0, 0); }
  } else { c = bit(ARMOR, state === 'empty' ? '#3a3a3a' : '#d9d9e8', '#1a1a22', state === 'empty' ? null : '#ffffff'); if (state === 'half') { const e = bit(ARMOR, '#3a3a3a', '#1a1a22'); const g = e.getContext('2d'); const f = bit(ARMOR, '#d9d9e8', '#1a1a22', '#fff', 0, 3.6); c = e; g.drawImage(f, 0, 0); } }
  iconCache[k] = c; return c;
}

// ---------- skins ----------
export const SKINS = [
  { name: 'Steve', shirt: [0, 170, 170], pants: [58, 56, 140], hair: [74, 51, 31], skin: [199, 142, 104], shoe: [105, 105, 105] },
  { name: 'Rot', shirt: [190, 40, 40], pants: [40, 40, 50], hair: [30, 22, 16], skin: [220, 170, 130], shoe: [60, 60, 60] },
  { name: 'Blau', shirt: [50, 90, 200], pants: [210, 210, 215], hair: [200, 170, 60], skin: [235, 190, 150], shoe: [90, 90, 90] },
  { name: 'Gruen', shirt: [60, 160, 60], pants: [90, 60, 40], hair: [20, 20, 20], skin: [150, 100, 70], shoe: [50, 50, 50] },
  { name: 'Lila', shirt: [140, 60, 180], pants: [30, 30, 60], hair: [240, 240, 240], skin: [230, 180, 140], shoe: [40, 40, 40] },
  { name: 'Orange', shirt: [235, 130, 30], pants: [60, 60, 70], hair: [130, 70, 30], skin: [210, 160, 120], shoe: [80, 80, 80] },
  { name: 'Schwarz', shirt: [35, 35, 40], pants: [25, 25, 30], hair: [15, 15, 15], skin: [190, 135, 100], shoe: [10, 10, 10] },
  { name: 'Gold', shirt: [240, 200, 40], pants: [120, 120, 130], hair: [100, 60, 20], skin: [225, 175, 135], shoe: [70, 70, 70] },
];
export function paintSkin(idx) {
  const S = SKINS[idx % SKINS.length], [c, g] = pxCanvas(64);
  const fill = (x, y, w, h, col, s = 0) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const r = hrand(x + i, y + j, idx + 3); P(g, x + i, y + j, `rgb(${clamp(col[0] + (r - 0.5) * (s || 14))},${clamp(col[1] + (r - 0.5) * (s || 14))},${clamp(col[2] + (r - 0.5) * (s || 14))})`); } };
  // head
  fill(0, 8, 32, 8, S.skin); fill(8, 0, 16, 8, S.skin);
  fill(8, 0, 8, 8, S.hair); fill(0, 8, 32, 3, S.hair, 20); fill(24, 8, 8, 8, S.hair, 20); fill(0, 8, 8, 4, S.hair); fill(16, 8, 8, 4, S.hair);
  fill(8, 8, 8, 2, S.hair, 20); fill(8, 8, 1, 4, S.hair); fill(15, 8, 1, 4, S.hair);
  fill(9, 12, 2, 1, [250, 250, 250], 4); fill(13, 12, 2, 1, [250, 250, 250], 4); fill(10, 12, 1, 1, [70, 50, 150], 2); fill(13, 12, 1, 1, [70, 50, 150], 2);
  fill(11, 14, 2, 1, [S.skin[0] - 45, S.skin[1] - 45, S.skin[2] - 40], 4); fill(10, 14, 4, 1, [140, 80, 60], 4); fill(11, 13, 2, 1, [S.skin[0] - 25, S.skin[1] - 25, S.skin[2] - 25], 4);
  // body
  fill(16, 16, 24, 4, S.shirt); fill(16, 20, 24, 12, S.shirt);
  // arms (right at 40,16 / left at 32,48)
  for (const [ox, oy] of [[40, 16], [32, 48]]) { fill(ox + 4, oy, 8, 4, S.shirt); fill(ox, oy + 4, 16, 12, S.skin); fill(ox, oy + 4, 16, 4, S.shirt); fill(ox + 4, oy, 4, 4, S.shirt); fill(ox + 8, oy, 4, 4, S.skin); }
  // legs (right 0,16 / left 16,48)
  for (const [ox, oy] of [[0, 16], [16, 48]]) { fill(ox + 4, oy, 4, 4, S.pants); fill(ox + 8, oy, 4, 4, S.shoe); fill(ox, oy + 4, 16, 12, S.pants); fill(ox, oy + 12, 16, 4, S.shoe); }
  return c;
}
export function skinTexture(idx, custom) {
  const base = paintSkin(idx); const tex = new THREE.CanvasTexture(base);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  if (custom) {
    const img = new Image();
    img.onload = () => {
      if (img.width !== 64 || (img.height !== 64 && img.height !== 32)) return;
      const g = base.getContext('2d'); g.clearRect(0, 0, 64, 64); g.drawImage(img, 0, 0);
      if (img.height === 32) { g.drawImage(base, 0, 16, 16, 16, 16, 48, 16, 16); g.drawImage(base, 40, 16, 16, 16, 32, 48, 16, 16); }
      tex.needsUpdate = true;
    };
    img.src = custom;
  }
  return tex;
}
export function armorTexture(mat) {
  const col = { diamond: [51, 235, 203], iron: [216, 216, 216], leather: [160, 101, 64] }[mat] || [200, 200, 200];
  const [c, g] = pxCanvas(16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const r = hrand(x, y, 33), edge = x % 8 === 0 || y % 8 === 0; const k = edge ? 0.7 : 0.9 + r * 0.25; P(g, x, y, `rgb(${clamp(col[0] * k)},${clamp(col[1] * k)},${clamp(col[2] * k)})`); }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function menuBackground() {
  const [c, g] = pxCanvas(16); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const p = GEN.dirt(x, y, hrand(x, y, 1)); g.fillStyle = `rgb(${p[0] * 0.5},${p[1] * 0.5},${p[2] * 0.5})`; g.fillRect(x, y, 1, 1); }
  return c.toDataURL();
}
