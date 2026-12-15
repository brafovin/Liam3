import * as THREE from 'three';
import { BLOCKS, isTransparent } from '/shared/blocks.js';
import { ITEMS } from '/shared/items.js';
import { weaponMesh, arrowModel } from './weapons.js';
import { buildAtlas, tileUV, faceTile, itemIcon, armorTexture, crackTextures, hrand } from './textures.js';

export const atlas = buildAtlas();
export const blockMat = new THREE.MeshStandardMaterial({ map: atlas.texture, normalMap: atlas.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.93, metalness: 0, envMapIntensity: 0.55, vertexColors: true, alphaTest: 0.5 });
export const waterMat = new THREE.MeshStandardMaterial({ map: atlas.texture, vertexColors: true, roughness: 0.06, metalness: 0.15, envMapIntensity: 1.6, transparent: true, opacity: 0.74, depthWrite: false });
const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas.texture, alphaTest: 0.5 });

// ---------------- world chunks ----------------
const FACES = [
  { n: [0, 1, 0], f: 0, s: 1.0, v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], f: 1, s: 0.5, v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [1, 0, 0], f: 2, s: 0.6, v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], f: 2, s: 0.6, v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 0, 1], f: 2, s: 0.8, v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], f: 2, s: 0.8, v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const CS = 16;
const AOF = [0.55, 0.7, 0.85, 1];
export class WorldView {
  constructor(scene) { this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.meshes = new Map(); this.world = null; }
  load(world) {
    this.clear(); this.world = world;
    for (let cy = 0; cy < Math.ceil(world.sy / CS); cy++) for (let cz = 0; cz < Math.ceil(world.sz / CS); cz++) for (let cx = 0; cx < Math.ceil(world.sx / CS); cx++) this.build(cx, cy, cz);
  }
  clear() { for (const m of this.meshes.values()) { this.group.remove(m); m.geometry.dispose(); } this.meshes.clear(); }
  setBlock(x, y, z, id) {
    const w = this.world; if (!w.inb(x, y, z)) return;
    w.set(x, y, z, id);
    const cx = Math.floor(x / CS), cy = Math.floor(y / CS), cz = Math.floor(z / CS);
    this.build(cx, cy, cz);
    if (x % CS === 0) this.build(cx - 1, cy, cz); if (x % CS === CS - 1) this.build(cx + 1, cy, cz);
    if (y % CS === 0) this.build(cx, cy - 1, cz); if (y % CS === CS - 1) this.build(cx, cy + 1, cz);
    if (z % CS === 0) this.build(cx, cy, cz - 1); if (z % CS === CS - 1) this.build(cx, cy, cz + 1);
  }
  build(cx, cy, cz) {
    const w = this.world, key = cx + ',' + cy + ',' + cz;
    if (cx < 0 || cy < 0 || cz < 0 || cx * CS >= w.sx || cy * CS >= w.sy || cz * CS >= w.sz) return;
    for (const k of [key, key + 'w']) { const old = this.meshes.get(k); if (old) { this.group.remove(old); old.geometry.dispose(); this.meshes.delete(k); } }
    const mk = () => ({ pos: [], col: [], uv: [], idx: [], nor: [] }), land = mk(), wat = mk();
    const x0 = cx * CS, y0 = cy * CS, z0 = cz * CS;
    const sol = (x, y, z) => { const i = w.get(x, y, z); return i !== 0 && !isTransparent(i) ? 1 : 0; };
    for (let y = y0; y < Math.min(y0 + CS, w.sy); y++) for (let z = z0; z < Math.min(z0 + CS, w.sz); z++) for (let x = x0; x < Math.min(x0 + CS, w.sx); x++) {
      const id = w.get(x, y, z); if (!id) continue;
      const fluid = !!BLOCKS[id].fluid, T = fluid ? wat : land, { pos, col, uv, idx, nor } = T;
      for (const F of FACES) {
        const nb = w.get(x + F.n[0], y + F.n[1], z + F.n[2]);
        if (nb && (!isTransparent(nb) || nb === id)) continue;
        const [u0, v0, u1, v1] = tileUV(faceTile(id, F.f), atlas.rows);
        const base = pos.length / 3, ao = [], vv = 0.93 + 0.14 * hrand(x + z * 131, y, 3) + (id === 7 ? (hrand(x, z, y) - 0.5) * 0.22 : 0);
        const na = F.n[0] ? 0 : F.n[1] ? 1 : 2, a = (na + 1) % 3, b = (na + 2) % 3;
        const lower = fluid && w.get(x, y + 1, z) !== id; // water surface sits slightly below the block top
        F.v.forEach((v, i) => {
          pos.push(x + v[0], y + (lower && v[1] === 1 ? 0.88 : v[1]), z + v[2]);
          const bx = x + F.n[0], by = y + F.n[1], bz = z + F.n[2];
          const da = v[a] * 2 - 1, db = v[b] * 2 - 1;
          const p1 = [bx, by, bz], p2 = [bx, by, bz], p3 = [bx, by, bz];
          p1[a] += da; p2[b] += db; p3[a] += da; p3[b] += db;
          const s1 = sol(...p1), s2 = sol(...p2), c = sol(...p3);
          const o = s1 && s2 ? 0 : 3 - (s1 + s2 + c); ao.push(o);
          const k = F.s * AOF[o] * vv; col.push(k, k, id === 7 ? k * 0.92 : k); nor.push(F.n[0], F.n[1], F.n[2]);
          uv.push(i === 0 || i === 3 ? u0 : u1, i < 2 ? v0 : v1);
        });
        if (ao[0] + ao[2] > ao[1] + ao[3]) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
      }
    }
    const emit = (T, mat, k, shadow) => {
      if (!T.idx.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(T.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(T.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(T.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T.uv, 2)); g.setIndex(T.idx);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; if (shadow) { m.castShadow = true; m.customDepthMaterial = depthMat; } else m.renderOrder = 2;
      this.group.add(m); this.meshes.set(k, m);
    };
    emit(land, blockMat, key, true); emit(wat, waterMat, key + 'w', false);
  }
}
export function blockGeometry(id) {
  const pos = [], col = [], uv = [], idx = [], nor = [];
  for (const F of FACES) {
    const [u0, v0, u1, v1] = tileUV(faceTile(id, F.f), atlas.rows), base = pos.length / 3;
    F.v.forEach((v, i) => { pos.push(v[0] - 0.5, v[1] - 0.5, v[2] - 0.5); nor.push(...F.n); col.push(F.s, F.s, F.s); uv.push(i === 0 || i === 3 ? u0 : u1, i < 2 ? v0 : v1); });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

// ---------------- sky ----------------
export const SUN_DIR = new THREE.Vector3(-0.43, 0.7, -0.53).normalize();
function fbmTile(size, per, seed) {
  const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sm = (t) => t * t * (3 - 2 * t); const h = (a, b) => hrand(((a % per) + per) % per, ((b % per) + per) % per, seed); const u = sm(fx), v = sm(fy); return h(xi, yi) * (1 - u) * (1 - v) + h(xi + 1, yi) * u * (1 - v) + h(xi, yi + 1) * (1 - u) * v + h(xi + 1, yi + 1) * u * v; };
  return (x, y) => { let a = 0, amp = 0.5, f = 1, tot = 0; for (let o = 0; o < 4; o++) { a += amp * vn(x * per / size * f, y * per / size * f); tot += amp; amp *= 0.5; f *= 2; } return a / tot; };
}
function cloudTexture() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N), f = fbmTile(N, 4, 11), f2 = fbmTile(N, 8, 23);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = f(x, y), a = Math.max(0, Math.min(1, (d - 0.47) / 0.2)), sh = 0.78 + 0.22 * f2(x + 12, y + 7), o = (y * N + x) * 4;
    img.data[o] = 255 * sh; img.data[o + 1] = 255 * (sh * 0.5 + 0.5) * 0.99; img.data[o + 2] = 255; img.data[o + 3] = 235 * a;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function puffTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 9; i++) { const x = 40 + hrand(i, 1, 9) * 176, y = 56 + hrand(i, 2, 9) * 24, r = 26 + hrand(i, 3, 9) * 30; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(250,252,255,0.6)'); gr.addColorStop(1, 'rgba(240,246,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  const gr = g.createLinearGradient(0, 40, 0, 110); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(120,150,200,0.35)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function glowTexture(rgb = '255,255,255') {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.25, `rgba(${rgb},0.45)`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function makeSky(scene, voidY) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 sunDir;
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 zen = vec3(0.07, 0.25, 0.80), mid = vec3(0.30, 0.55, 0.95), hor = vec3(0.70, 0.84, 1.0);
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.25, h)); c = mix(c, zen, smoothstep(0.2, 0.9, h));
        if (h < 0.0) c = mix(hor, vec3(0.62, 0.78, 0.98), clamp(-h * 3.0, 0.0, 1.0));
        float s = max(dot(d, sunDir), 0.0);
        c += vec3(1.0, 0.78, 0.45) * pow(s, 8.0) * 0.18 + vec3(1.0, 0.85, 0.55) * pow(s, 64.0) * 0.4 + vec3(1.0, 0.95, 0.8) * pow(s, 700.0) * 1.2;
        c += vec3(1.0) * smoothstep(0.9990, 0.9996, s) * 3.0;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), mat); sky.renderOrder = -10; scene.add(sky);
  scene.fog = new THREE.Fog(0xb5d3fb, 110, 300);
  const ct = cloudTexture(); ct.repeat.set(6, 6);
  const mkSea = (y, op, rep) => { const t = ct.clone(); t.needsUpdate = true; t.repeat.set(rep, rep); const m = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: op, depthWrite: false, fog: false })); m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); return { m, t }; };
  const haze = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshBasicMaterial({ color: 0x9cc0f2, fog: false })); haze.rotation.x = -Math.PI / 2; haze.position.y = voidY + 4; scene.add(haze);
  const seas = [mkSea(voidY + 6, 1, 5), mkSea(voidY + 9.5, 0.85, 8), mkSea(voidY + 13, 0.55, 3.5)];
  const pt = puffTexture(), clouds = new THREE.Group();
  for (let i = 0; i < 34; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: pt, transparent: true, opacity: 0.92, fog: false, depthWrite: false })); const w = 60 + hrand(i, 1, 4) * 90; sp.scale.set(w, w * 0.5, 1); sp.position.set((hrand(i, 3, 1) - 0.5) * 700, 55 + hrand(i, 4, 1) * 70, (hrand(i, 5, 1) - 0.5) * 700); clouds.add(sp); }
  scene.add(clouds);
  return { sky, clouds, update(dt, camPos) { clouds.position.x += dt * 1.5; if (clouds.position.x > 250) clouds.position.x = -250; sky.position.copy(camPos); seas.forEach((q, i) => { q.m.position.x = camPos.x; q.m.position.z = camPos.z; q.t.offset.x += dt * 0.0012 * (i + 1); q.t.offset.y += dt * 0.0004 * (i + 1); }); haze.position.x = camPos.x; haze.position.z = camPos.z; } };
}

let envTex = null;
export function getEnv(renderer) {
  if (envTex) return envTex;
  const sc = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 sunDir;
      void main(){ vec3 d = normalize(vDir); float h = d.y;
        vec3 c = mix(vec3(0.75, 0.86, 1.0), vec3(0.18, 0.42, 0.9), smoothstep(0.0, 0.8, h));
        if (h < 0.0) c = mix(vec3(0.75, 0.86, 1.0), vec3(0.32, 0.30, 0.26), clamp(-h * 2.5, 0.0, 1.0));
        float s = max(dot(d, sunDir), 0.0); c += vec3(1.0, 0.9, 0.7) * (pow(s, 12.0) * 0.5 + pow(s, 300.0) * 30.0);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  const pm = new THREE.PMREMGenerator(renderer); envTex = pm.fromScene(sc, 0.02).texture; pm.dispose();
  return envTex;
}

// ---------------- item meshes (extruded pixels) ----------------
const extCache = {};
export function extrudeGeometry(id) {
  if (extCache[id]) return extCache[id];
  const c = itemIcon(id); const g2 = c.getContext('2d'); const W = c.width; const data = g2.getImageData(0, 0, W, W).data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < W && data[(y * W + x) * 4 + 3] > 20;
  const pos = [], col = [], idx = [], u = 1 / W, t = 1 / 32;
  const quad = (p, c, k) => { const b = pos.length / 3; for (const v of p) pos.push(v[0], v[1], v[2]); for (let i = 0; i < 4; i++) col.push(c[0] * k, c[1] * k, c[2] * k); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    if (!solid(x, y)) continue; const o = (y * W + x) * 4; const c3 = [data[o] / 255, data[o + 1] / 255, data[o + 2] / 255];
    const X0 = (x - W / 2) * u, X1 = X0 + u, Y1 = (W / 2 - y) * u, Y0 = Y1 - u;
    quad([[X0, Y0, t], [X1, Y0, t], [X1, Y1, t], [X0, Y1, t]], c3, 1);
    quad([[X1, Y0, -t], [X0, Y0, -t], [X0, Y1, -t], [X1, Y1, -t]], c3, 0.8);
    if (!solid(x - 1, y)) quad([[X0, Y0, -t], [X0, Y0, t], [X0, Y1, t], [X0, Y1, -t]], c3, 0.7);
    if (!solid(x + 1, y)) quad([[X1, Y0, t], [X1, Y0, -t], [X1, Y1, -t], [X1, Y1, t]], c3, 0.7);
    if (!solid(x, y - 1)) quad([[X0, Y1, t], [X1, Y1, t], [X1, Y1, -t], [X0, Y1, -t]], c3, 0.9);
    if (!solid(x, y + 1)) quad([[X0, Y0, -t], [X1, Y0, -t], [X1, Y0, t], [X0, Y0, t]], c3, 0.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return (extCache[id] = g);
}
const itemMat = new THREE.MeshBasicMaterial({ vertexColors: true });
export function itemMesh(id) { // unit = 1 block (16px => 1)
  if (!id) return null;
  const it = ITEMS[id]; if (!it) return null;
  if (it.t === 'block') { const m = new THREE.Mesh(blockGeometry(it.b), blockMat); m.scale.setScalar(0.5); const gr = new THREE.Group(); gr.add(m); gr.userData.block = true; return gr; }
  const real = weaponMesh(id); if (real) return real;
  const m = new THREE.Mesh(extrudeGeometry(id), itemMat); const gr = new THREE.Group(); gr.add(m); return gr;
}

// ---------------- player model ----------------
const S = 1.8 / 32;
const FACE_DEF = (x, y, z) => ({
  front: [[x, y, -z], [-x, y, -z], [-x, -y, -z], [x, -y, -z]],
  back: [[-x, y, z], [x, y, z], [x, -y, z], [-x, -y, z]],
  right: [[x, y, z], [x, y, -z], [x, -y, -z], [x, -y, z]],
  left: [[-x, y, -z], [-x, y, z], [-x, -y, z], [-x, -y, -z]],
  top: [[x, y, z], [-x, y, z], [-x, y, -z], [x, y, -z]],
  bottom: [[x, -y, -z], [-x, -y, -z], [-x, -y, z], [x, -y, z]],
});
export function mcBox(w, h, d, u, v, inflate = 0, plain = false) {
  const hx = (w / 2 + inflate) * S, hy = (h / 2 + inflate) * S, hz = (d / 2 + inflate) * S;
  const F = FACE_DEF(hx, hy, hz);
  const R = { // [px, py, pw, ph] in skin pixels
    top: [u + d, v, w, d], bottom: [u + d + w, v, w, d], right: [u, v + d, d, h], front: [u + d, v + d, w, h], left: [u + d + w, v + d, d, h], back: [u + 2 * d + w, v + d, w, h],
  };
  const pos = [], uv = [], idx = [], nrm = [];
  const N = { front: [0, 0, -1], back: [0, 0, 1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0], bottom: [0, -1, 0] };
  for (const f of Object.keys(F)) {
    const [px, py, pw, ph] = R[f], b = pos.length / 3;
    const u0 = plain ? 0 : px / 64, u1 = plain ? 1 : (px + pw) / 64, v0 = plain ? 1 : 1 - py / 64, v1 = plain ? 0 : 1 - (py + ph) / 64;
    F[f].forEach((p, i) => { pos.push(...p); nrm.push(...N[f]); uv.push(i === 0 || i === 3 ? u0 : u1, i < 2 ? v0 : v1); });
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
const ARMOR_PARTS = {
  head: [8, 8, 8, 0, 0, 1.0], body: [8, 12, 4, 16, 16, 0.6], rArm: [4, 12, 4, 40, 16, 0.5], lArm: [4, 12, 4, 32, 48, 0.5], rLeg: [4, 12, 4, 0, 16, 0.4], lLeg: [4, 12, 4, 16, 48, 0.4],
};
export class PlayerModel {
  constructor(skinTex, armorMat) {
    this.root = new THREE.Group();
    this.mat = new THREE.MeshLambertMaterial({ map: skinTex, transparent: false });
    this.matCol = this.mat.emissive;
    const mk = (name, ox, oy, pivotY, px, py, pz) => {
      const [w, h, d, u, v] = ARMOR_PARTS[name];
      const g = mcBox(w, h, d, u, v); g.translate(0, pivotY * S, 0);
      const m = new THREE.Mesh(g, this.mat); m.position.set(px * S, py * S, pz * S); this.root.add(m); return m;
    };
    this.head = mk('head', 0, 0, 4, 0, 24, 0);
    this.body = mk('body', 0, 0, -6, 0, 24, 0);
    this.rArm = mk('rArm', 0, 0, -4, 6, 24, 0);
    this.lArm = mk('lArm', 0, 0, -4, -6, 24, 0);
    this.rLeg = mk('rLeg', 0, 0, -6, 2, 12, 0);
    this.lLeg = mk('lLeg', 0, 0, -6, -2, 12, 0);
    this.armorMat = null;
    if (armorMat) this.setArmor(armorMat);
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.walk = 0; this.amp = 0; this.swing = 0; this.hurt = 0; this.held = null; this.heldMesh = null; this.sneakT = 0;
    this.itemPivot = new THREE.Group(); this.itemPivot.position.set(0, -11 * S, -1.5 * S); this.rArm.add(this.itemPivot);
  }
  setArmor(mat) {
    this.armorMat = mat;
    const tex = armorTexture(mat); const am = new THREE.MeshLambertMaterial({ map: tex });
    for (const name of Object.keys(ARMOR_PARTS)) {
      const [w, h, d, u, v, inf] = ARMOR_PARTS[name]; const part = this[name];
      const pivot = name === 'head' ? 4 : name === 'body' ? -6 : name.includes('Arm') ? -4 : -6;
      const g = mcBox(w, h, d, u, v, inf, true); g.translate(0, pivot * S, 0);
      const m = new THREE.Mesh(g, am); part.add(m);
      if (name === 'head') { const crest = new THREE.Mesh(mcBox(8, 1, 8, 0, 0, 1.0, true), am); crest.geometry.translate(0, 8.5 * S, 0); part.add(crest); }
    }
  }
  setHeld(id) {
    if (this.held === id) return; this.held = id;
    if (this.heldMesh) { this.itemPivot.remove(this.heldMesh); this.heldMesh = null; }
    const m = itemMesh(id); if (!m) return;
    m.scale.setScalar(ITEMS[id].t === 'block' ? 0.6 : 1.1);
    m.rotation.set(0, Math.PI / 2, -0.6); m.position.set(0, -0.0, -0.18);
    if (ITEMS[id].t === 'block') { m.position.set(0, -0.05, -0.12); m.rotation.set(0, 0, 0); }
    this.heldMesh = m; this.itemPivot.add(m);
  }
  // st: {speed (blocks/tick), sneak, swing (0..1 progress or -1), blocking, eating, draw, pitch, dt}
  update(st) {
    const dt = st.dt;
    const target = Math.min(1, st.speed / 0.22);
    this.amp += (target - this.amp) * Math.min(1, dt * 12);
    this.walk += st.speed * 20 * dt * 1.55;
    const a = this.amp, sw = Math.cos(this.walk * 0.6662) * 1.4 * a;
    this.lArm.rotation.x = -sw * 0.8; this.rArm.rotation.x = sw * 0.8;
    this.rLeg.rotation.x = -sw; this.lLeg.rotation.x = sw;
    this.sneakT += ((st.sneak ? 1 : 0) - this.sneakT) * Math.min(1, dt * 14);
    const sn = this.sneakT;
    this.body.rotation.x = 0.5 * sn; this.head.position.y = (24 - 3.2 * sn) * S; this.head.position.z = -3.4 * sn * S;
    this.body.position.y = (24 - 3.2 * sn) * S; this.body.position.z = -0.0;
    this.rArm.position.y = this.lArm.position.y = (24 - 3.2 * sn) * S; this.rArm.position.z = this.lArm.position.z = 0;
    this.rLeg.position.z = this.lLeg.position.z = 0; this.rLeg.position.y = this.lLeg.position.y = (12 - 0.2 * sn) * S;
    this.rArm.rotation.x += 0.4 * sn; this.lArm.rotation.x += 0.4 * sn;
    this.head.rotation.x = st.pitch || 0;
    this.rArm.rotation.z = 0.04 * Math.sin(performance.now() / 1000 * 1.2); this.lArm.rotation.z = -this.rArm.rotation.z;
    if (st.held) this.rArm.rotation.x += 0.25;
    if (st.blocking) { this.rArm.rotation.x = -0.9 + 1.2; this.rArm.rotation.x = 1.0; this.rArm.rotation.y = -0.5; } else this.rArm.rotation.y = 0;
    if (st.eating) { this.rArm.rotation.x = 1.6 + Math.sin(performance.now() / 70) * 0.15; this.rArm.rotation.y = -0.4; }
    if (st.draw) { this.rArm.rotation.x = Math.PI / 2 - 0.1 + (st.pitch || 0); this.lArm.rotation.x = Math.PI / 2 + (st.pitch || 0); this.lArm.rotation.y = 0.5; } else this.lArm.rotation.y = 0;
    if (st.swing >= 0 && st.swing < 1) { const p = st.swing; this.rArm.rotation.x = 1.3 + Math.sin(Math.sqrt(p) * Math.PI) * -1.7 + 0.2; this.rArm.rotation.y = Math.sin(p * Math.PI) * 0.4; this.body.rotation.y = Math.sin(Math.sqrt(p) * Math.PI * 2) * 0.15; } else this.body.rotation.y = 0;
    if (this.hurt > 0) { this.hurt -= dt; this.mat.emissive.setRGB(0.7 * Math.min(1, this.hurt * 6), 0, 0); } else this.mat.emissive.setRGB(0, 0, 0);
  }
}

// ---------------- first person hand ----------------
export class HandView {
  constructor(skinTex) {
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(70, 1, 0.01, 10);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6)); const dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(1, 2, 1); this.scene.add(dl);
    this.mat = new THREE.MeshLambertMaterial({ map: skinTex });
    this.arm = new THREE.Mesh((() => { const g = mcBox(4, 12, 4, 40, 16); g.translate(0, -5.5 * S, 0); return g; })(), this.mat);
    this.arm.scale.setScalar(2.2);
    this.holder = new THREE.Group(); this.scene.add(this.holder); this.holder.add(this.arm);
    this.itemPivot = new THREE.Group(); this.holder.add(this.itemPivot);
    this.id = null; this.mesh = null; this.equip = 1; this.t = 0; this.swing = -1; this.bob = 0;
  }
  setItem(id) { if (id === this.id) return; this.id = id; this.equip = 0; if (this.mesh) { this.itemPivot.remove(this.mesh); this.mesh = null; } this.mesh = itemMesh(id); if (this.mesh) this.itemPivot.add(this.mesh); }
  startSwing() { this.swing = 0; }
  resize(aspect, fov) { this.cam.aspect = aspect; this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
  update(dt, st) { // st: {bob, bobAmt, eating, blocking, draw, hurt}
    this.equip = Math.min(1, this.equip + dt * 5);
    if (this.swing >= 0) { this.swing += dt * 4.2; if (this.swing >= 1) this.swing = -1; }
    const sp = this.swing >= 0 ? this.swing : 0, sw = this.swing >= 0 ? Math.sin(Math.sqrt(sp) * Math.PI) : 0, sw2 = this.swing >= 0 ? Math.sin(sp * sp * Math.PI) : 0;
    const h = this.holder; const it = this.id ? ITEMS[this.id] : null;
    const bx = Math.sin(st.bob) * 0.015 * st.bobAmt, by = Math.abs(Math.cos(st.bob)) * 0.02 * st.bobAmt;
    let px = 0.52 + bx, py = -0.36 - by - (1 - this.equip) * 0.7, pz = -0.9, rx = 0, ry = 0, rz = 0;
    if (!it) { px = 0.52; py = -0.62 - by; pz = -0.65 - sw * 0.2; rx = -1.1 + sw * 0.6; ry = 0.2 - sw * 0.5; rz = 0.1; this.arm.visible = true; this.itemPivot.visible = false; }
    else { this.arm.visible = false; this.itemPivot.visible = true; }
    if (it) {
      px += -sw * 0.35; py += -sw * 0.15 + sw2 * 0.05; pz += -sw * 0.45; rx += -sw * 0.9; ry += sw2 * 0.4; rz += -sw2 * 0.5;
      if (st.blocking) { px = 0.2; py = -0.4; pz = -0.7; rx = 0.2; ry = 0.6; rz = 0.4; }
      if (st.eating) { px = 0.1 + Math.sin(st.eatT * 11) * 0.02; py = -0.25 + Math.sin(st.eatT * 11) * 0.03; pz = -0.55; rx = 0.4; ry = 0.1; }
      if (st.draw) { px = 0.0; py = -0.2 - st.draw * 0.03; pz = -0.6 - st.draw * 0.05; rx = 0; ry = 0.1; }
    }
    h.position.set(px, py, pz); h.rotation.set(rx, ry, rz);
    if (it) { const blk = it.t === 'block'; this.itemPivot.scale.setScalar(blk ? 0.5 : 0.6); this.itemPivot.position.set(0, 0, 0); if (blk) this.itemPivot.rotation.set(0.15, 0.6, 0); else if (it.t === 'bow') this.itemPivot.rotation.set(0.15, -0.6, 0.25); else this.itemPivot.rotation.set(0.25, -0.55, 1.2); }
    if (st.hurt) this.mat.emissive.setRGB(0.5, 0, 0); else this.mat.emissive.setRGB(0, 0, 0);
  }
  render(renderer) { if (!this.scene.environment) { this.scene.environment = getEnv(renderer); this.scene.environmentIntensity = 1; } renderer.clearDepth(); renderer.render(this.scene, this.cam); }
}

// ---------------- particles ----------------
export class Particles {
  constructor(scene) {
    this.scene = scene; this.list = [];
    this.geo = new THREE.BoxGeometry(1, 1, 1);
    this.pool = [];
  }
  spawn(x, y, z, n, color, { speed = 3, life = 0.6, size = 0.1, gravity = 14, up = 1 } = {}) {
    for (let i = 0; i < n; i++) {
      let m = this.pool.pop();
      if (!m) { m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color })); this.scene.add(m); }
      m.material.color.set(Array.isArray(color) ? color[Math.floor(Math.random() * color.length)] : color); m.visible = true;
      m.position.set(x, y, z); const s = size * (0.6 + Math.random() * 0.8); m.scale.setScalar(s);
      this.list.push({ m, vx: (Math.random() - 0.5) * speed, vy: (Math.random() * up) * speed * 0.8 + 0.5, vz: (Math.random() - 0.5) * speed, life: life * (0.6 + Math.random() * 0.8), g: gravity });
    }
    if (this.list.length > 400) { const o = this.list.shift(); o.m.visible = false; this.pool.push(o.m); }
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]; p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; this.pool.push(p.m); this.list.splice(i, 1); continue; }
      p.vy -= p.g * dt; p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; p.m.rotation.x += dt * 5; p.m.rotation.y += dt * 4;
    }
  }
}

// ---------------- misc meshes ----------------
export function makeNametag(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: true }));
  sp.scale.set(1.6, 0.4, 1);
  sp.userData.draw = (hp, abs) => {
    const g = c.getContext('2d'); g.clearRect(0, 0, 256, 64);
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(8, 6, 240, 52);
    g.font = 'bold 26px monospace'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(name, 128, 30);
    g.font = 'bold 20px monospace'; g.fillStyle = '#ff5555'; g.fillText('♥ ' + (Math.round(hp * 10) / 10) + (abs > 0 ? ' +' + Math.round(abs) : ''), 128, 52);
    t.needsUpdate = true;
  };
  sp.userData.draw(20, 0);
  return sp;
}
export function makeCrystal() {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), new THREE.MeshBasicMaterial({ color: 0xff7de8, transparent: true, opacity: 0.75 }));
  const inner = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.9), new THREE.MeshBasicMaterial({ color: 0x2a2530 }));
  base.position.y = -0.7; const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('255,110,235'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.scale.set(3.4, 3.4, 1); g.add(outer, inner, base, glow); g.userData.glow = glow; g.userData.spin = [outer, inner]; return g;
}
export function makeArrow() { // tip points to -Z (flight direction)
  const m = arrowModel(), g = new THREE.Group(); m.scale.setScalar(0.85); m.rotation.x = -Math.PI / 2; m.position.z = 0.35; g.add(m); return g;
}
export function makeSpriteIcon(id, size = 0.4) {
  const t = new THREE.CanvasTexture(itemIcon(id)); t.magFilter = THREE.NearestFilter;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true })); s.scale.set(size, size, 1); return s;
}
export function makeOutline() {
  const g = new THREE.BoxGeometry(1.004, 1.004, 1.004);
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x000000 })); l.visible = false; return l;
}
export function makeCrack() {
  const tex = crackTextures();
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.006, 1.006, 1.006), new THREE.MeshBasicMaterial({ map: tex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  m.visible = false; m.userData.set = (s) => { m.material.map = tex[Math.max(0, Math.min(9, s))]; m.material.needsUpdate = true; }; return m;
}
