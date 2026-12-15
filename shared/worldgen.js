// Procedural "random world": an island with beaches, lakes, mountains, caves, biomes and trees.
// Deterministic for a given seed, so server and clients build the identical world.
import { B } from './blocks.js';

export const SEA = 26;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(x, z, s) { let h = (x * 374761393 + z * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z, s) {
  const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0, sm = (t) => t * t * (3 - 2 * t);
  const a = hash(x0, z0, s), b = hash(x0 + 1, z0, s), c = hash(x0, z0 + 1, s), d = hash(x0 + 1, z0 + 1, s), u = sm(fx), v = sm(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, s, oct = 4) { let a = 0, amp = 0.5, f = 1, tot = 0; for (let i = 0; i < oct; i++) { a += amp * vnoise(x * f, z * f, s + i * 17); tot += amp; amp *= 0.5; f *= 2; } return a / tot; }
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

function tree(w, x, y, z, h, kind) {
  for (let i = 0; i < h; i++) w.set(x, y + i, z, B.LOG);
  if (kind === 'spruce') { // narrow conifer
    for (let dy = 2; dy <= h + 1; dy++) { const r = Math.max(0, Math.min(2, Math.floor((h + 1 - dy) / 2))); for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) { if (Math.abs(dx) + Math.abs(dz) > r + 1) continue; if (!w.get(x + dx, y + dy, z + dz)) w.set(x + dx, y + dy, z + dz, B.LEAVES); } }
    return;
  }
  for (let dy = h - 2; dy <= h + 1; dy++) {
    const r = dy >= h ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r && (dy >= h || (dx + dz) % 2 === 0)) continue;
      if (!w.get(x + dx, y + dy, z + dz)) w.set(x + dx, y + dy, z + dz, B.LEAVES);
    }
  }
}

export function generateWorld(w, seed) {
  const sx = w.sx, sz = w.sz, s = seed | 0, rnd = rng(s ^ 0x9e3779b9);
  const H = new Int16Array(sx * sz), TOP = new Uint8Array(sx * sz), BIO = new Uint8Array(sx * sz); // BIO: 0 plains 1 desert 2 snow 3 mountain
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const nx = x / (sx - 1) * 2 - 1, nz = z / (sz - 1) * 2 - 1, d = Math.hypot(nx, nz);
    const mask = Math.max(0, Math.min(1, 1 - Math.pow(Math.max(0, d - 0.42) / 0.62, 2.0)));
    const base = fbm(x / 52, z / 52, s, 4), mount = fbm(x / 34 + 50, z / 34 - 50, s + 7, 4);
    let h = 31 + (base - 0.5) * 22 + Math.pow(Math.max(0, mount - 0.52) * 2.1, 1.7) * 36;
    h = 6 + (h - 6) * mask;
    h = Math.max(3, Math.min(w.sy - 14, Math.round(h)));
    const temp = fbm(x / 95 + 300, z / 95, s + 3, 2);
    const i = z * sx + x; H[i] = h;
    BIO[i] = h >= 46 ? 3 : temp > 0.6 ? 1 : temp < 0.4 ? 2 : 0;
  }
  const cave = (x, y, z) => vnoise(x * 0.12 + y * 0.31, z * 0.12 - y * 0.27, s + 11) * vnoise(x * 0.07 - y * 0.2, z * 0.07 + y * 0.35, s + 13);
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const i = z * sx + x, h = H[i], bio = BIO[i], beach = h <= SEA + 1;
    let top = B.GRASS, sub = B.DIRT;
    if (beach) { top = B.SAND; sub = B.SAND; }
    else if (bio === 1) { top = B.SAND; sub = B.SANDSTONE; }
    else if (bio === 3) { top = h >= 54 ? B.SNOW : (hash(x, z, s) < 0.35 ? B.COBBLE : B.STONE); sub = B.STONE; }
    else if (bio === 2) { top = B.SNOW; sub = B.DIRT; }
    TOP[i] = top;
    w.set(x, 0, z, B.BEDROCK); if (hash(x, z, s + 1) < 0.5) w.set(x, 1, z, B.BEDROCK);
    for (let y = 1; y <= h; y++) {
      if (y === 1 && w.get(x, 1, z)) continue;
      let id = y === h ? top : y >= h - 3 ? sub : B.STONE;
      if (y >= 4 && y < h - 6 && cave(x, y, z) > 0.46) id = 0;
      w.set(x, y, z, id);
    }
    for (let y = h + 1; y <= SEA; y++) w.set(x, y, z, B.WATER);
  }
  // trees
  const forest = (x, z) => fbm(x / 28 + 90, z / 28, s + 5, 3);
  for (let gz = 3; gz < sz - 3; gz += 4) for (let gx = 3; gx < sx - 3; gx += 4) {
    const x = gx + Math.floor(rnd() * 4), z = gz + Math.floor(rnd() * 4); if (x >= sx - 3 || z >= sz - 3) continue;
    const i = z * sx + x, h = H[i], top = TOP[i], bio = BIO[i];
    if (h <= SEA + 1 || (top !== B.GRASS && top !== B.SNOW)) { rnd(); rnd(); continue; }
    const p = forest(x, z) > 0.55 ? 0.95 : 0.3, r1 = rnd(), r2 = rnd();
    if (r1 > p) continue;
    if (w.get(x, h + 1, z)) continue;
    tree(w, x, h + 1, z, 4 + Math.floor(r2 * 3), bio === 2 ? 'spruce' : 'oak');
  }
  // spawns: two flat land spots ~40 blocks apart
  const flat = (x, z) => { const h = H[z * sx + x]; for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= sx || zz >= sz) return false; if (Math.abs(H[zz * sx + xx] - h) > 1) return false; } return h >= SEA + 2; };
  const cand = []; for (let z = 8; z < sz - 8; z += 3) for (let x = 8; x < sx - 8; x += 3) if (flat(x, z)) cand.push([x, z]);
  let A, Bp;
  if (cand.length >= 2) {
    A = cand[Math.floor(rnd() * cand.length)];
    let best = Infinity; Bp = cand[0];
    for (const c of cand) { const sc = Math.abs(Math.hypot(c[0] - A[0], c[1] - A[1]) - 42); if (sc < best) { best = sc; Bp = c; } }
  } else { A = [sx / 2 - 8 | 0, sz / 2 | 0]; Bp = [sx / 2 + 8 | 0, sz / 2 | 0]; for (const [x, z] of [A, Bp]) { w.box(x - 3, SEA - 2, z - 3, x + 3, SEA + 1, z + 3, B.STONE); } }
  const spawn = ([x, z], to) => {
    const y = (H[z * sx + x] > 0 && w.get(x, H[z * sx + x], z) ? H[z * sx + x] : w.height(x, z)) + 1; // terrain height, never the top of a tree
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) for (let dy = -1; dy < 9; dy++) { const id = w.get(x + dx, y + dy, z + dz); if (id === B.LOG || id === B.LEAVES) w.set(x + dx, y + dy, z + dz, 0); }
    return [x + 0.5, y, z + 0.5, yawTo(to[0] - x, to[1] - z)];
  };
  // border wall (invisible collision is handled by physics; nothing to build here)
  return { spawns: [spawn(A, Bp), spawn(Bp, A)], voidY: -60 };
}
