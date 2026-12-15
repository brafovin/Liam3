import { B, isSolid } from './blocks.js';
// Minecraft-like player physics, 20 ticks per second. Yaw: 0 = looking toward -Z, forward = (-sin, -cos).
export const PW = 0.3, PH = 1.8, EYE = 1.62, STEP = 0.6;
const EPS = 1e-7;

function collect(world, x0, y0, z0, x1, y1, z1, out) {
  out.length = 0;
  for (let y = Math.floor(y0); y <= Math.floor(y1); y++)
    for (let z = Math.floor(z0); z <= Math.floor(z1); z++)
      for (let x = Math.floor(x0); x <= Math.floor(x1); x++)
        if (isSolid(world.get(x, y, z))) out.push(x, y, z);
}
const tmp = [];
// bounding box helper: p.x,p.y,p.z feet center
function clipMove(world, bb, dx, dy, dz) {
  // bb = [minx,miny,minz,maxx,maxy,maxz]
  collect(world, bb[0] + Math.min(0, dx) - 0.01, bb[1] + Math.min(0, dy) - 0.01, bb[2] + Math.min(0, dz) - 0.01,
    bb[3] + Math.max(0, dx) + 0.01, bb[4] + Math.max(0, dy) + 0.01, bb[5] + Math.max(0, dz) + 0.01, tmp);
  // Y
  for (let i = 0; i < tmp.length; i += 3) {
    const bx = tmp[i], by = tmp[i + 1], bz = tmp[i + 2];
    if (bb[3] <= bx + EPS || bb[0] >= bx + 1 - EPS || bb[5] <= bz + EPS || bb[2] >= bz + 1 - EPS) continue;
    if (dy > 0 && bb[4] <= by + EPS) dy = Math.min(dy, by - bb[4]);
    else if (dy < 0 && bb[1] >= by + 1 - EPS) dy = Math.max(dy, by + 1 - bb[1]);
  }
  bb[1] += dy; bb[4] += dy;
  for (let i = 0; i < tmp.length; i += 3) {
    const bx = tmp[i], by = tmp[i + 1], bz = tmp[i + 2];
    if (bb[4] <= by + EPS || bb[1] >= by + 1 - EPS || bb[5] <= bz + EPS || bb[2] >= bz + 1 - EPS) continue;
    if (dx > 0 && bb[3] <= bx + EPS) dx = Math.min(dx, bx - bb[3]);
    else if (dx < 0 && bb[0] >= bx + 1 - EPS) dx = Math.max(dx, bx + 1 - bb[0]);
  }
  bb[0] += dx; bb[3] += dx;
  for (let i = 0; i < tmp.length; i += 3) {
    const bx = tmp[i], by = tmp[i + 1], bz = tmp[i + 2];
    if (bb[4] <= by + EPS || bb[1] >= by + 1 - EPS || bb[3] <= bx + EPS || bb[0] >= bx + 1 - EPS) continue;
    if (dz > 0 && bb[5] <= bz + EPS) dz = Math.min(dz, bz - bb[5]);
    else if (dz < 0 && bb[2] >= bz + 1 - EPS) dz = Math.max(dz, bz + 1 - bb[2]);
  }
  bb[2] += dz; bb[5] += dz;
  return [dx, dy, dz];
}
const mkbb = (p) => [p.x - PW, p.y, p.z - PW, p.x + PW, p.y + PH, p.z + PW];
export function overlapsSolid(world, x, y, z) {
  collect(world, x - PW + 0.001, y + 0.001, z - PW + 0.001, x + PW - 0.001, y + PH - 0.001, z + PW - 0.001, tmp);
  return tmp.length > 0;
}
function hasGroundBelow(world, bb, dx, dz) {
  const b = bb.slice(); b[0] += dx; b[3] += dx; b[2] += dz; b[5] += dz;
  const r = clipMove(world, b, 0, -STEP, 0);
  return r[1] > -STEP + 1e-4; // collided within step distance
}

export function moveEntity(world, p, dx, dy, dz, sneak) {
  const ox = dx, oy = dy, oz = dz;
  if (sneak && p.og) {
    const bb0 = mkbb(p);
    while (dx !== 0 && !hasGroundBelow(world, bb0, dx, 0)) { if (Math.abs(dx) < 0.05) dx = 0; else dx -= Math.sign(dx) * 0.05; }
    while (dz !== 0 && !hasGroundBelow(world, bb0, 0, dz)) { if (Math.abs(dz) < 0.05) dz = 0; else dz -= Math.sign(dz) * 0.05; }
    while (dx !== 0 && dz !== 0 && !hasGroundBelow(world, bb0, dx, dz)) {
      if (Math.abs(dx) < 0.05) dx = 0; else dx -= Math.sign(dx) * 0.05;
      if (Math.abs(dz) < 0.05) dz = 0; else dz -= Math.sign(dz) * 0.05;
    }
  }
  const sx = dx, sz = dz;
  let bb = mkbb(p);
  let r = clipMove(world, bb, dx, dy, dz);
  let [rx, ry, rz] = r;
  const onGroundNow = dy !== ry && dy < 0;
  if ((p.og || onGroundNow) && (rx !== sx || rz !== sz)) {
    // try step up
    const bb2 = mkbb(p);
    const up = clipMove(world, bb2, 0, STEP, 0);
    const r2 = clipMove(world, bb2, sx, 0, sz);
    const down = clipMove(world, bb2, 0, -(up[1]), 0);
    if (r2[0] * r2[0] + r2[2] * r2[2] > rx * rx + rz * rz) {
      bb = bb2; rx = r2[0]; rz = r2[2]; ry = up[1] + down[1] + 0; // net y
      ry = bb[1] - p.y;
    }
  }
  p.x = (bb[0] + bb[3]) / 2; p.y = bb[1]; p.z = (bb[2] + bb[5]) / 2;
  p.x = Math.max(0.31, Math.min(world.sx - 0.31, p.x)); p.z = Math.max(0.31, Math.min(world.sz - 0.31, p.z)); // invisible world border
  p.hitX = rx !== sx; p.hitZ = rz !== sz;
  p.og = oy !== ry && oy < 0 ? true : (oy < 0 ? false : false);
  if (p.hitX) p.vx = 0;
  if (p.hitZ) p.vz = 0;
  if (oy !== ry) p.vy = 0;
  return p;
}

// input: {f,s,jump,sprint,sneak}; p has x,y,z,vx,vy,vz,yaw,og,speed (effect level), sprint
export function tickPlayer(world, p, inp) {
  const sneak = !!inp.sneak;
  if (Math.abs(p.vx) < 0.005) p.vx = 0;
  if (Math.abs(p.vz) < 0.005) p.vz = 0;
  if (Math.abs(p.vy) < 0.005) p.vy = 0;
  if (p.jt > 0) p.jt--;
  let f = inp.f * 0.98, s = inp.s * 0.98;
  if (sneak) { f *= 0.3; s *= 0.3; }
  const inW = world.get(Math.floor(p.x), Math.floor(p.y + 0.3), Math.floor(p.z)) === B.WATER;
  p.inWater = inW;
  if (inW) { // swimming
    let d = Math.sqrt(s * s + f * f);
    if (d >= 0.01) {
      if (d < 1) d = 1;
      d = 0.02 * (p.sprint ? 1.3 : 1) / d; s *= d; f *= d;
      p.vx += f * -Math.sin(p.yaw) + s * Math.cos(p.yaw); p.vz += f * -Math.cos(p.yaw) + s * -Math.sin(p.yaw);
    }
    if (inp.jump && (p.hitX || p.hitZ)) p.vy = Math.max(p.vy, 0.3); // climb out onto the shore
    moveEntity(world, p, p.vx, p.vy, p.vz, false);
    p.vy = p.vy * 0.8 - 0.02; if (inp.jump) p.vy += 0.04; else if (sneak) p.vy -= 0.04;
    p.vx *= 0.8; p.vz *= 0.8;
    return p;
  }
  if (inp.jump && p.og && !p.jt) {
    p.vy = 0.42; p.jt = 10;
    if (p.sprint) { p.vx -= Math.sin(p.yaw) * 0.2; p.vz -= Math.cos(p.yaw) * 0.2; }
  }
  const slip = p.og ? 0.546 : 0.91;
  let accel;
  if (p.og) {
    const base = 0.1 * (p.sprint ? 1.3 : 1) * (1 + 0.2 * (p.speed || 0));
    accel = base * (0.16277136 / (slip * slip * slip));
  } else accel = p.sprint ? 0.026 : 0.02;
  let d = Math.sqrt(s * s + f * f);
  if (d >= 0.01) {
    if (d < 1) d = 1;
    d = accel / d; s *= d; f *= d;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    p.vx += f * fx + s * rx; p.vz += f * fz + s * rz;
  }
  moveEntity(world, p, p.vx, p.vy, p.vz, sneak);
  p.vy = (p.vy - 0.08) * 0.98;
  p.vx *= slip; p.vz *= slip;
  return p;
}
export function newPhys(x = 0, y = 0, z = 0) { return { x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, og: false, sprint: false, jt: 0, speed: 0 }; }

// Voxel DDA raycast. returns {x,y,z,nx,ny,nz,dist,id} or null
export function raycast(world, ox, oy, oz, dx, dy, dz, maxDist) {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity, tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tx = dx !== 0 ? ((sx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity;
  let ty = dy !== 0 ? ((sy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity;
  let tz = dz !== 0 ? ((sz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;
  for (let i = 0; i < 200; i++) {
    const id = world.get(x, y, z);
    if (id && id !== B.WATER) return { x, y, z, nx, ny, nz, dist: t, id };
    if (tx < ty && tx < tz) { t = tx; if (t > maxDist) return null; x += sx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
    else if (ty < tz) { t = ty; if (t > maxDist) return null; y += sy; ty += tdy; nx = 0; ny = -sy; nz = 0; }
    else { t = tz; if (t > maxDist) return null; z += sz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
  }
  return null;
}
// ray vs AABB; returns distance or -1
export function rayAABB(ox, oy, oz, dx, dy, dz, b, maxDist) {
  let tmin = 0, tmax = maxDist;
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < b[i] || o[i] > b[i + 3]) return -1; }
    else {
      let t1 = (b[i] - o[i]) / d[i], t2 = (b[i + 3] - o[i]) / d[i];
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}
export const playerBox = (p, grow = 0) => [p.x - PW - grow, p.y - grow, p.z - PW - grow, p.x + PW + grow, p.y + PH + grow, p.z + PW + grow];
export function distToBox(px, py, pz, b) {
  const dx = Math.max(b[0] - px, 0, px - b[3]), dy = Math.max(b[1] - py, 0, py - b[4]), dz = Math.max(b[2] - pz, 0, pz - b[5]);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
