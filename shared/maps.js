import { B } from './blocks.js';
import { World } from './world.js';
import { generateWorld } from './worldgen.js';

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(x, z, s) { let h = (x * 374761393 + z * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z, s) {
  const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
  const sm = (t) => t * t * (3 - 2 * t);
  const a = hash(x0, z0, s), b = hash(x0 + 1, z0, s), c = hash(x0, z0 + 1, s), d = hash(x0 + 1, z0 + 1, s);
  const u = sm(fx), v = sm(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

function tree(w, x, y, z, h = 4 + 0 | 0) {
  for (let i = 0; i < h; i++) w.set(x, y + i, z, B.LOG);
  for (let dy = h - 2; dy <= h + 1; dy++) {
    const r = dy >= h ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r && (dy >= h || (dx + dz) % 2 === 0)) continue;
      if (!w.get(x + dx, y + dy, z + dz)) w.set(x + dx, y + dy, z + dz, B.LEAVES);
    }
  }
}
// round island with tapered underside
function island(w, cx, cz, topY, r, depth, o = {}) {
  const top = o.top ?? B.GRASS, mid = o.mid ?? B.DIRT, deep = o.deep ?? B.STONE, seed = o.seed ?? 1, wob = o.wob ?? 0.1;
  for (let y = topY - depth; y <= topY; y++) {
    const t = (topY - y) / depth;
    for (let z = cz - r - 2; z <= cz + r + 2; z++) for (let x = cx - r - 2; x <= cx + r + 2; x++) {
      const dx = x - cx, dz = z - cz;
      const rr = r * Math.pow(1 - t, 0.55) * (1 + (vnoise(x * 0.25, z * 0.25, seed + y) - 0.5) * wob * 4 * t);
      if (dx * dx + dz * dz <= rr * rr) w.set(x, y, z, y === topY ? top : y >= topY - 2 ? mid : deep);
    }
  }
}
function disc(w, cx, cz, y, r, id) { for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r + 0.5) w.set(x, y, z, id); }
function pillar(w, x, y, z, h, id) { for (let i = 0; i < h; i++) w.set(x, y + i, z, id); }
function scatterTrees(w, rnd, n, cx, cz, rmin, rmax, topY, avoid = []) {
  let placed = 0, tries = 0;
  while (placed < n && tries++ < 600) {
    const a = rnd() * Math.PI * 2, d = rmin + rnd() * (rmax - rmin);
    const x = Math.round(cx + Math.cos(a) * d), z = Math.round(cz + Math.sin(a) * d);
    if (w.get(x, topY, z) !== B.GRASS) continue;
    if (avoid.some(([ax, az, ar]) => (x - ax) ** 2 + (z - az) ** 2 < ar * ar)) continue;
    if (w.get(x, topY + 1, z)) continue;
    tree(w, x, topY + 1, z, 4 + Math.floor(rnd() * 2)); placed++;
  }
}
const duelSpawns = (cx, cz, y, d, axis = 'x') => axis === 'x'
  ? [[cx - d + 0.5, y, cz + 0.5, yawTo(d, 0)], [cx + d + 0.5, y, cz + 0.5, yawTo(-d, 0)]]
  : [[cx + 0.5, y, cz - d + 0.5, yawTo(0, d)], [cx + 0.5, y, cz + d + 0.5, yawTo(0, -d)]];

const M = {};
const def = (id, name, mode, dims, build) => { M[id] = { id, name, mode, sx: dims[0], sy: dims[1], sz: dims[2], build }; };

def('sky_isles', 'Sky Isles', 'nodebuff', [64, 64, 64], (w) => {
  const rnd = rng(11), T = 36;
  island(w, 32, 32, T, 18, 16, { seed: 3 });
  island(w, 10, 32, 46, 5, 6, { seed: 5 }); island(w, 54, 24, 52, 6, 7, { seed: 6 }); island(w, 50, 52, 30, 4, 5, { seed: 7 });
  scatterTrees(w, rnd, 6, 32, 32, 9, 15, T, [[20, 32, 5], [44, 32, 5]]);
  return { spawns: duelSpawns(32, 32, T + 1, 12), voidY: 8 };
});
def('floating_ruins', 'Floating Ruins', 'nodebuff', [64, 64, 64], (w) => {
  const rnd = rng(21), T = 36;
  island(w, 32, 32, T, 16, 14, { seed: 9, top: B.GRASS });
  disc(w, 32, 32, T, 4, B.STONEBRICK); disc(w, 32, 32, T + 1, 2, B.STONEBRICK);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; pillar(w, Math.round(32 + Math.cos(a) * 10), T + 1, Math.round(32 + Math.sin(a) * 10), 3 + Math.floor(rnd() * 4), i % 2 ? B.STONEBRICK : B.COBBLE); }
  island(w, 8, 12, 44, 4, 5, { seed: 2 }); island(w, 56, 54, 26, 5, 6, { seed: 4 });
  return { spawns: duelSpawns(32, 32, T + 1, 12, 'z'), voidY: 8 };
});
def('sky_arena', 'Sky Arena', 'sword', [64, 64, 64], (w) => {
  const T = 36;
  for (let y = T - 8; y <= T; y++) { const r = 15 - (T - y) * 1.5; if (r > 0) disc(w, 32, 32, y, Math.floor(r), y === T ? B.QUARTZ : B.STONEBRICK); }
  for (let z = 17; z <= 47; z++) for (let x = 17; x <= 47; x++) if ((x - 32) ** 2 + (z - 32) ** 2 <= 225 && ((x + z) % 4 === 0) && w.get(x, T, z)) w.set(x, T, z, B.STONEBRICK);
  for (const [dx, dz] of [[7, 7], [-7, 7], [7, -7], [-7, -7]]) pillar(w, 32 + dx, T + 1, 32 + dz, 5, B.QUARTZ);
  return { spawns: duelSpawns(32, 32, T + 1, 11), voidY: 8 };
});
def('nether_bridge', 'Nether Bridge', 'sword', [64, 64, 64], (w) => {
  const T = 36;
  w.box(10, T - 2, 28, 53, T - 1, 36, B.NETHERRACK); w.box(10, T, 28, 53, T, 36, B.NETHERRACK);
  w.box(10, T, 28, 53, T, 28, B.QUARTZ); w.box(10, T, 36, 53, T, 36, B.QUARTZ);
  w.box(10, T + 1, 28, 53, T + 1, 28, B.NETHERRACK); w.box(10, T + 1, 36, 53, T + 1, 36, B.NETHERRACK);
  for (let x = 14; x <= 50; x += 6) { pillar(w, x, T + 1, 28, 3, B.STONEBRICK); pillar(w, x, T + 1, 36, 3, B.STONEBRICK); }
  w.box(24, T - 8, 31, 25, T - 3, 33, B.NETHERRACK); w.box(38, T - 8, 31, 39, T - 3, 33, B.NETHERRACK);
  return { spawns: [[13, T + 1, 32, yawTo(1, 0)], [50, T + 1, 32, yawTo(-1, 0)]].map((s) => [s[0] + 0.5, s[1], s[2] + 0.5, s[3]]), voidY: 8 };
});
def('mesa_plateau', 'Mesa Plateau', 'axe', [64, 64, 64], (w) => {
  const T = 36, rnd = rng(5);
  island(w, 32, 32, T, 17, 14, { seed: 12, top: B.SAND, mid: B.SANDSTONE, deep: B.SANDSTONE });
  disc(w, 32, 32, T + 1, 6, B.SANDSTONE); disc(w, 32, 32, T + 2, 3, B.SANDSTONE);
  for (let i = 0; i < 6; i++) { const a = rnd() * 6.28, d = 9 + rnd() * 5; pillar(w, Math.round(32 + Math.cos(a) * d), T + 1, Math.round(32 + Math.sin(a) * d), 2 + Math.floor(rnd() * 3), B.SANDSTONE); }
  return { spawns: duelSpawns(32, 32, T + 1, 13), voidY: 8 };
});
def('ruins', 'Ancient Ruins', 'axe', [64, 64, 64], (w) => {
  const T = 36, rnd = rng(31);
  w.box(16, T - 3, 16, 47, T - 1, 47, B.STONE); w.box(16, T, 16, 47, T, 47, B.STONEBRICK);
  for (let z = 16; z <= 47; z++) for (let x = 16; x <= 47; x++) if (hash(x, z, 4) < 0.25) w.set(x, T, z, B.COBBLE);
  for (let i = 0; i < 12; i++) { const x = 19 + Math.floor(rnd() * 26), z = 19 + Math.floor(rnd() * 26); if (Math.abs(x - 32) < 5 && Math.abs(z - 32) < 3) continue; if (rnd() < 0.5) w.box(x, T + 1, z, x + 2 + Math.floor(rnd() * 3), T + 1 + Math.floor(rnd() * 3), z, B.STONEBRICK); else w.box(x, T + 1, z, x, T + 1 + Math.floor(rnd() * 3), z + 2 + Math.floor(rnd() * 3), B.COBBLE); }
  return { spawns: duelSpawns(32, 32, T + 1, 12), voidY: 8 };
});
def('end_platform', 'The End', 'crystal', [64, 64, 64], (w) => {
  const T = 36, rnd = rng(41);
  for (let y = T - 5; y <= T; y++) disc(w, 32, 32, y, Math.max(3, 15 - (T - y) * 2), y === T ? B.ENDSTONE : B.ENDSTONE);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; pillar(w, Math.round(32 + Math.cos(a) * 11), T + 1, Math.round(32 + Math.sin(a) * 11), 3 + Math.floor(rnd() * 6), B.OBSIDIAN); }
  w.box(31, T, 31, 33, T, 33, B.BEDROCK); w.box(31, T + 1, 31, 33, T + 1, 33, B.OBSIDIAN);
  return { spawns: duelSpawns(32, 32, T + 1, 9), voidY: 8 };
});
def('obsidian_pillars', 'Obsidian Pit', 'crystal', [64, 64, 64], (w) => {
  const T = 36, rnd = rng(51);
  w.box(18, T - 2, 18, 45, T - 1, 45, B.BEDROCK); w.box(18, T, 18, 45, T, 45, B.OBSIDIAN);
  for (let x = 18; x <= 45; x++) { w.set(x, T, 18, B.BEDROCK); w.set(x, T, 45, B.BEDROCK); } for (let z = 18; z <= 45; z++) { w.set(18, T, z, B.BEDROCK); w.set(45, T, z, B.BEDROCK); }
  for (let i = 0; i < 10; i++) { const x = 21 + Math.floor(rnd() * 22), z = 21 + Math.floor(rnd() * 22); if (Math.abs(z - 32) < 3 && (Math.abs(x - 24) < 3 || Math.abs(x - 40) < 3)) continue; pillar(w, x, T + 1, z, 2 + Math.floor(rnd() * 4), B.OBSIDIAN); }
  return { spawns: [[24.5, T + 1, 32.5, yawTo(1, 0)], [39.5, T + 1, 32.5, yawTo(-1, 0)]], voidY: 8 };
});
function uhc(w, seed, trees, hillAmp) {
  const T = 32, r = 40, cx = 48, cz = 48, rnd = rng(seed);
  for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) {
    const d = Math.hypot(x - cx, z - cz); if (d > r) continue;
    const h = T + Math.round((vnoise(x * 0.07, z * 0.07, seed) - 0.5) * hillAmp * 2) - (d > r - 6 ? Math.round((d - (r - 6)) * 0.6) : 0);
    const depth = Math.min(h - 8, 12 + Math.round(2 * (r - d) / 6));
    for (let y = h - 14; y <= h; y++) { if (y < 0) continue; w.set(x, y, z, y === h ? B.GRASS : y >= h - 3 ? B.DIRT : B.STONE); }
  }
  scatterTreesAny(w, rnd, trees, cx, cz, 6, r - 6);
  return { spawns: [[cx - 26 + 0.5, w.height(cx - 26, cz) + 1, cz + 0.5, yawTo(1, 0)], [cx + 26 + 0.5, w.height(cx + 26, cz) + 1, cz + 0.5, yawTo(-1, 0)]], voidY: 4 };
}
function scatterTreesAny(w, rnd, n, cx, cz, rmin, rmax) {
  let placed = 0, tries = 0;
  while (placed < n && tries++ < 3000) {
    const a = rnd() * Math.PI * 2, d = rmin + rnd() * (rmax - rmin);
    const x = Math.round(cx + Math.cos(a) * d), z = Math.round(cz + Math.sin(a) * d);
    if (Math.abs(x - (cx - 26)) < 4 && Math.abs(z - cz) < 4) continue; if (Math.abs(x - (cx + 26)) < 4 && Math.abs(z - cz) < 4) continue;
    const y = w.height(x, z); if (y < 0 || w.get(x, y, z) !== B.GRASS) continue;
    tree(w, x, y + 1, z, 4 + Math.floor(rnd() * 3)); placed++;
  }
}
def('uhc_meadow', 'UHC Meadow', 'builduhc', [96, 56, 96], (w) => uhc(w, 61, 28, 3));
def('uhc_forest', 'UHC Forest', 'builduhc', [96, 56, 96], (w) => uhc(w, 71, 70, 5));
def('boxing_ring', 'Boxing Ring', 'boxing', [64, 64, 64], (w) => {
  const T = 36;
  disc(w, 32, 32, T - 1, 14, B.STONE); disc(w, 32, 32, T, 14, B.QUARTZ);
  w.box(23, T, 23, 41, T, 41, B.WOOL_R); w.box(24, T, 24, 40, T, 40, B.WOOL_B); w.box(25, T, 25, 39, T, 39, B.WOOL_W);
  for (let i = 23; i <= 41; i++) for (const [x, z] of [[i, 23], [i, 41], [23, i], [41, i]]) { w.set(x, T + 1, z, B.WOOL_R); w.set(x, T + 2, z, B.GLASS); w.set(x, T + 3, z, B.GLASS); }
  for (const [x, z] of [[23, 23], [41, 23], [23, 41], [41, 41]]) pillar(w, x, T + 1, z, 4, B.WOOL_R);
  return { spawns: duelSpawns(32, 32, T + 1, 5), voidY: 8 };
});
def('boxing_cage', 'Stone Cage', 'boxing', [64, 64, 64], (w) => {
  const T = 36;
  w.box(22, T - 2, 22, 42, T - 1, 42, B.STONE); w.box(22, T, 22, 42, T, 42, B.STONEBRICK);
  for (let i = 22; i <= 42; i++) for (const [x, z] of [[i, 22], [i, 42], [22, i], [42, i]]) for (let h = 1; h <= 4; h++) w.set(x, T + h, z, h < 3 ? B.STONEBRICK : B.GLASS);
  return { spawns: duelSpawns(32, 32, T + 1, 6), voidY: 8 };
});
def('sumo_round', 'Sumo Arena', 'sumo', [48, 48, 48], (w) => {
  const T = 30;
  for (let r = 8; r >= 0; r -= 2) { disc(w, 24, 24, T, r, (r / 2) % 2 ? B.WOOL_W : B.WOOL_R); }
  disc(w, 24, 24, T - 1, 8, B.WOOL_K); disc(w, 24, 24, T, 0, B.GOLD);
  return { spawns: duelSpawns(24, 24, T + 1, 5), voidY: 22 };
});
def('sumo_square', 'Sumo Square', 'sumo', [48, 48, 48], (w) => {
  const T = 30;
  w.box(18, T - 1, 18, 30, T, 30, B.SANDSTONE); w.box(19, T, 19, 29, T, 29, B.QUARTZ); w.box(21, T, 21, 27, T, 27, B.SANDSTONE);
  return { spawns: duelSpawns(24, 24, T + 1, 4), voidY: 22 };
});
def('classic_arena', 'Classic Arena', 'classic', [64, 64, 64], (w) => {
  const T = 36, rnd = rng(81);
  w.box(12, T - 4, 12, 51, T - 1, 51, B.DIRT); w.box(12, T, 12, 51, T, 51, B.GRASS);
  for (let i = 12; i <= 51; i++) for (const [x, z] of [[i, 12], [i, 51], [12, i], [51, i]]) { w.set(x, T + 1, z, B.STONEBRICK); w.set(x, T + 2, z, B.STONEBRICK); if (i % 2 === 0) w.set(x, T + 3, z, B.STONEBRICK); }
  scatterTrees(w, rnd, 8, 32, 32, 6, 16, T, [[22, 32, 5], [42, 32, 5]]);
  for (let i = 0; i < 6; i++) { const x = 18 + Math.floor(rnd() * 28), z = 18 + Math.floor(rnd() * 28); if (Math.abs(z - 32) < 3) continue; w.box(x, T + 1, z, x + 1, T + 1 + (i % 2), z, B.COBBLE); }
  return { spawns: duelSpawns(32, 32, T + 1, 11), voidY: 8 };
});
def('sky_fortress', 'Sky Fortress', 'classic', [64, 64, 64], (w) => {
  const T = 36;
  for (let y = T - 7; y <= T; y++) disc(w, 32, 32, y, Math.max(4, 17 - (T - y) * 2), y === T ? B.STONEBRICK : B.COBBLE);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const cx = 32 + sx * 11, cz = 32 + sz * 11; w.box(cx - 2, T + 1, cz - 2, cx + 2, T + 1, cz + 2, B.COBBLE); w.box(cx - 1, T + 2, cz - 1, cx + 1, T + 2, cz + 1, B.STONEBRICK); w.set(cx, T + 3, cz, B.STONEBRICK); }
  disc(w, 32, 32, T + 1, 2, B.GOLD); disc(w, 32, 32, T + 1, 1, B.GLASS);
  return { spawns: duelSpawns(32, 32, T + 1, 13), voidY: 8 };
});

def('world_random', 'Zufällige Welt', 'world', [128, 80, 128], (w, seed) => generateWorld(w, seed));

export const MAPS = M;
export function buildMap(id, seed = 1) {
  const m = M[id];
  const w = new World(m.sx, m.sy, m.sz);
  const info = m.build(w, seed);
  return { world: w, spawns: info.spawns, voidY: info.voidY, def: m };
}
export const mapsForMode = (mode) => Object.values(M).filter((m) => m.mode === mode);
