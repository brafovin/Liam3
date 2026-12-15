// Detailed 3D weapon models with PBR materials (steel blades with fuller, wrapped leather grips, wooden hafts, recurve bow).
// All models are built upright (+Y = along the weapon, origin = grip end) and wrapped into a diagonal "icon frame"
// (handle bottom-left, tip top-right, ~1 unit) so they use the same hand poses as the pixel items.
import * as THREE from 'three';
import { hrand } from './textures.js';

function tex(w, h, fn, srgb = true, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, gg, b] = fn(x, y); const o = (y * w + x) * 4; img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.repeat.set(...rep); return t;
}
const T = {};
const brushed = () => T.brushed || (T.brushed = tex(64, 256, (x, y) => { const v = 120 + hrand(x, 3, 1) * 70 + hrand(x >> 1, y >> 4, 2) * 40 + hrand(x, y, 5) * 20; return [v, v, v]; }, false));
const leather = () => T.leather || (T.leather = tex(64, 64, (x, y) => { const s = ((x + y) % 8) < 4 ? 1 : 0.72, n = 0.85 + hrand(x, y, 9) * 0.3; return [58 * s * n, 38 * s * n, 24 * s * n]; }, true, [1, 3]));
const wood = (tone = 1) => T['wood' + tone] || (T['wood' + tone] = tex(64, 256, (x, y) => { const g = 0.7 + hrand(x, 0, 4) * 0.5 + hrand(x >> 1, y >> 5, 6) * 0.25 + hrand(x, y, 8) * 0.08; return [118 * g * tone, 78 * g * tone, 42 * g * tone]; }, true));
const woodBump = () => T.woodBump || (T.woodBump = tex(64, 256, (x, y) => { const v = 90 + hrand(x, 0, 4) * 120; return [v, v, v]; }, false));

const steel = (color, rough = 0.2) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: rough, roughnessMap: brushed(), bumpMap: brushed(), bumpScale: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.2, envMapIntensity: 1.6, flatShading: true });
const MAT = {
  iron: () => steel(0xcdd3d8, 0.32),
  diamond: () => new THREE.MeshPhysicalMaterial({ color: 0x59e3e8, metalness: 0.55, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 2.0, emissive: 0x0b4f58, emissiveIntensity: 0.5, flatShading: true }),
  gold: () => new THREE.MeshStandardMaterial({ color: 0xe2b341, metalness: 1, roughness: 0.28, envMapIntensity: 1.5 }),
  dark: () => new THREE.MeshStandardMaterial({ color: 0x4a4d54, metalness: 0.9, roughness: 0.4, envMapIntensity: 1.2 }),
  leather: () => new THREE.MeshStandardMaterial({ map: leather(), roughness: 0.85, metalness: 0 }),
  wood: (tone = 1) => new THREE.MeshStandardMaterial({ map: wood(tone), bumpMap: woodBump(), bumpScale: 0.6, roughness: 0.7, metalness: 0 }),
};

// blade with diamond cross-section and a fuller (groove), tapering to a point
function blade({ len, w0, w1, tip, t }) {
  const ring = [[-1, 0], [-0.55, 1], [-0.2, 0.55], [0.2, 0.55], [0.55, 1], [1, 0], [0.55, -1], [0.2, -0.55], [-0.2, -0.55], [-0.55, -1]];
  const st = []; for (let i = 0; i <= 6; i++) { const y = (len - tip) * i / 6; st.push([y, w0 + (w1 - w0) * i / 6, t * (1 - 0.15 * i / 6)]); }
  st.push([len - tip * 0.5, w1 * 0.6, t * 0.6]); st.push([len, 0.001, 0.001]);
  const pos = [], uv = [], idx = [];
  st.forEach(([y, w, th]) => ring.forEach(([rx, rz], k) => { pos.push(rx * w, y, rz * th); uv.push(k / ring.length, y / len); }));
  const n = ring.length;
  for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + (k + 1) % n, c = (i + 1) * n + (k + 1) % n, d = (i + 1) * n + k; idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const M = (geo, mat) => { const m = new THREE.Mesh(geo, mat); return m; };

function sword(kind) {
  const g = new THREE.Group(), bm = MAT[kind](), accent = kind === 'diamond' ? MAT.gold() : MAT.dark();
  const pommel = M(new THREE.SphereGeometry(0.05, 20, 14), accent); pommel.scale.set(1, 0.8, 1); pommel.position.y = -0.035; g.add(pommel);
  const grip = M(new THREE.CylinderGeometry(0.027, 0.031, 0.23, 18), MAT.leather()); grip.position.y = 0.115; g.add(grip);
  for (const y of [0.03, 0.08, 0.13, 0.18]) { const r = M(new THREE.TorusGeometry(0.031, 0.0055, 8, 20), accent); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); }
  const guard = M(new THREE.CapsuleGeometry(0.024, 0.30, 6, 14), accent); guard.rotation.z = Math.PI / 2; guard.position.y = 0.245; guard.scale.set(1, 1, 1.2); g.add(guard);
  for (const s of [-1, 1]) { const tip = M(new THREE.SphereGeometry(0.03, 14, 10), accent); tip.position.set(s * 0.165, 0.255, 0); g.add(tip); }
  const boss = M(new THREE.BoxGeometry(0.075, 0.05, 0.062), accent); boss.position.y = 0.26; g.add(boss);
  const b = M(blade({ len: 0.96, w0: kind === 'diamond' ? 0.056 : 0.05, w1: kind === 'diamond' ? 0.05 : 0.045, tip: 0.2, t: 0.0155 }), bm); b.position.y = 0.285; g.add(b);
  g.userData.len = 1.25; return g;
}
function axe(kind) {
  const g = new THREE.Group(), hm = kind === 'diamond' ? steel(0x58cfd6, 0.16) : MAT[kind](), haft = MAT.wood(0.95);
  const h = M(new THREE.CylinderGeometry(0.026, 0.032, 1.08, 16), haft); h.position.y = 0.42; g.add(h);
  const end = M(new THREE.SphereGeometry(0.036, 14, 10), haft); end.position.y = -0.12; end.scale.y = 0.7; g.add(end);
  const wrap = M(new THREE.CylinderGeometry(0.034, 0.034, 0.26, 16), MAT.leather()); wrap.position.y = 0.1; g.add(wrap);
  const s = new THREE.Shape();
  s.moveTo(0.0, 0.76); s.lineTo(-0.04, 0.76); s.quadraticCurveTo(-0.15, 0.7, -0.22, 0.65); s.quadraticCurveTo(-0.27, 0.86, -0.22, 1.05);
  s.quadraticCurveTo(-0.15, 1.0, -0.04, 0.97); s.lineTo(0.0, 0.97); s.lineTo(0.06, 0.95); s.lineTo(0.06, 0.78); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 3, curveSegments: 14 }); geo.translate(0, 0, -0.0225);
  const head = M(geo, hm); g.add(head);
  for (const y of [0.77, 0.96]) { const c = M(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 16), MAT.dark()); c.position.y = y; g.add(c); }
  g.userData.len = 1.2; return g;
}
function bow() {
  const g = new THREE.Group(), wm = MAT.wood(1.05);
  const pts = [[0.03, -0.66], [-0.01, -0.52], [-0.085, -0.3], [-0.115, 0], [-0.085, 0.3], [-0.01, 0.52], [0.03, 0.66]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const limb = M(new THREE.TubeGeometry(curve, 48, 0.017, 10, false), wm); g.add(limb);
  for (const s of [-1, 1]) { const n = M(new THREE.SphereGeometry(0.02, 10, 8), MAT.dark()); n.position.set(0.032, 0.665 * s, 0); g.add(n); }
  const grip = M(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 16), MAT.leather()); grip.position.set(-0.115, 0, 0); g.add(grip);
  const str = M(new THREE.CylinderGeometry(0.0035, 0.0035, 1.33, 6), new THREE.MeshStandardMaterial({ color: 0xe9e4d4, roughness: 0.9 })); str.position.set(0.032, 0, 0); g.add(str);
  g.userData.len = 1.34; return g;
}
export function arrowModel() {
  const g = new THREE.Group();
  const shaft = M(new THREE.CylinderGeometry(0.011, 0.011, 0.8, 8), MAT.wood(1.1)); shaft.position.y = 0.4; g.add(shaft);
  const head = M(new THREE.ConeGeometry(0.03, 0.11, 4), steel(0xb8bec4, 0.3)); head.position.y = 0.855; head.rotation.y = Math.PI / 4; g.add(head);
  const fm = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) { const f = M(new THREE.BoxGeometry(0.004, 0.13, 0.055), i === 0 ? new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.9 }) : fm); f.position.set(0, 0.08, 0); f.rotation.y = i * Math.PI * 2 / 3; f.children.length; const w = new THREE.Group(); f.position.x = 0.028 * Math.cos(0); w.rotation.y = i * Math.PI * 2 / 3; w.add(f); g.add(w); }
  g.userData.len = 0.92; return g;
}

const BUILD = { diamond_sword: () => sword('diamond'), iron_sword: () => sword('iron'), diamond_axe: () => axe('diamond'), bow, arrow: arrowModel };
export const hasWeaponModel = (id) => !!BUILD[id];
// wrapped into the diagonal icon frame
export function weaponMesh(id) {
  const make = BUILD[id]; if (!make) return null;
  const inner = make(), len = inner.userData.len, outer = new THREE.Group();
  inner.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  const s = id === 'bow' ? 0.95 : 1.12 / len * (id === 'arrow' ? 0.9 : 1);
  inner.scale.setScalar(s);
  if (id === 'bow') { inner.position.set(0, 0, 0); } else { inner.rotation.z = -Math.PI / 4; inner.position.set(-0.43, -0.43, 0); }
  outer.add(inner); outer.userData.realistic = true; outer.userData.weapon = id; return outer;
}
