import * as THREE from 'three';
import { MODES, ARMORS, BOXING_HITS } from '/shared/modes.js';
import { ITEMS } from '/shared/items.js';
import { BLOCKS, B, breakTime } from '/shared/blocks.js';
import { SEA } from '/shared/worldgen.js';
import { buildMap } from '/shared/maps.js';
import { tickPlayer, newPhys, raycast, rayAABB, playerBox, overlapsSolid, EYE, PW, PH } from '/shared/physics.js';
import { WorldView, SUN_DIR, getEnv, makeSky, PlayerModel, HandView, Particles, makeNametag, makeCrystal, makeArrow, makeSpriteIcon, makeOutline, makeCrack } from './render.js';
import { skinTexture, itemIcon, hudIcon, faceTile, tileCanvases, armorIcon } from './textures.js';
import { sfx } from './audio.js';

const $ = (s) => document.querySelector(s);
const lerp = (a, b, t) => a + (b - a) * t;
const lerpAng = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };
function copyCanvas(src, size) { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); if (size) { c.style.width = c.style.height = size + 'px'; } return c; }
function iconEl(id) { const src = itemIcon(id); const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, 32, 32); return c; }
function slotEl(s, extra = '') { const d = document.createElement('div'); d.className = 'slot ' + extra; if (s) { d.appendChild(iconEl(s.id)); if (s.n > 1) { const n = document.createElement('span'); n.className = 'n'; n.textContent = s.n; d.appendChild(n); } } return d; }

export class Game {
  constructor(app) { this.app = app; this.renderer = app.renderer; this.net = app.net; this.running = false; }

  // ---------------------------------------------------------------- setup
  start(info) {
    this.info = info; this.mode = MODES[info.mode]; this.you = info.you; this.opts = this.app.opts;
    const map = buildMap(info.map, info.seed); this.world = map.world; this.voidY = map.voidY;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(this.opts.fov, 1, 0.05, 700);
    this.sky = makeSky(this.scene, this.voidY);
    this.scene.environment = getEnv(this.renderer); this.scene.environmentIntensity = 0.6;
    this.scene.add(new THREE.AmbientLight(0xdfe9ff, 1.25)); this.scene.add(new THREE.HemisphereLight(0xaed0ff, 0x9a8a6a, 0.45));
    const sun = this.sun = new THREE.DirectionalLight(0xfff1d6, 1.9); sun.castShadow = !this.app.lowQuality; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = sc.bottom = -36; sc.right = sc.top = 36; sc.near = 1; sc.far = 180; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2;
    this.scene.add(sun, sun.target);
    this.view = new WorldView(this.scene); this.view.load(this.world);
    if (this.mode.world) { // endless ocean around the generated island
      const W = this.world, sea = SEA + 0.88, big = 1600, mat = new THREE.MeshLambertMaterial({ color: 0x2f6fc0, transparent: true, opacity: 0.9, depthWrite: false });
      for (const [x, z, w, d] of [[-big / 2, W.sz / 2, big, W.sz + 2 * big], [W.sx + big / 2, W.sz / 2, big, W.sz + 2 * big], [W.sx / 2, -big / 2, W.sx, big], [W.sx / 2, W.sz + big / 2, W.sx, big]]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, sea, z); m.receiveShadow = true; m.renderOrder = 1; this.scene.add(m);
      }
      this.waterOv = document.getElementById('water-ov');
    }
    this.parts = new Particles(this.scene);
    this.outline = makeOutline(); this.crack = makeCrack(); this.scene.add(this.outline, this.crack);
    const myTex = skinTexture(this.app.profile.color || 0, this.app.profile.skin), oppTex = skinTexture(info.opp.color ?? 3, info.opp.skin);
    const armor = ARMORS[this.mode.armor].mat;
    this.selfModel = new PlayerModel(myTex, armor); this.selfModel.root.visible = false; this.scene.add(this.selfModel.root);
    this.oppModel = new PlayerModel(oppTex, armor); this.scene.add(this.oppModel.root);
    this.hand = new HandView(myTex);
    this.nametag = makeNametag(info.opp.name); this.scene.add(this.nametag);

    this.me = Object.assign(newPhys(), { hp: 20, abs: 0, food: 20, speedT: 0 });
    this.prev = { x: 0, y: 0, z: 0 }; this.yaw = 0; this.pitch = 0; this.inv = new Array(36).fill(null); this.slot = 0;
    this.opp = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, tx: 0, ty: 0, tz: 0, tyaw: 0, tpitch: 0, hp: 20, abs: 0, sn: 0, bl: 0, h: null, speed: 0, init: false, swing: -1, dead: false, deadT: 0, og: 1 };
    this.scores = [0, 0]; this.hits = [0, 0]; this.state = 'wait'; this.ents = new Map();
    this.keys = {}; this.lmb = false; this.rmb = false; this.using = null; this.useT = 0; this.cool = 0; this.lastAtkTick = -99; this.tickN = 0;
    this.camMode = 0; this.sprintLatch = false; this.lastW = 0; this.eyeH = EYE; this.fov = this.opts.fov; this.hurtT = 0; this.shake = 0; this.walkDist = 0; this.bobAmt = 0; this.stepAcc = 0;
    this.mine = null; this.invOpen = false; this.cursor = null; this.acc = 0; this.last = performance.now(); this.fps = 60; this.frames = 0; this.fpsT = 0; this.cdEnd = 0; this.lastCount = 0;
    this.sendSwing = 0;
    this.buildHud();
    $('#hud').classList.remove('hidden'); $('#menu').classList.add('ingame');
    this.bind(); this.running = true; this.resize();
    $('#big').textContent = ''; $('#sub').textContent = '';
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }
  stop() {
    this.running = false; cancelAnimationFrame(this.raf); this.unbind();
    if (document.pointerLockElement) document.exitPointerLock();
    $('#hud').classList.add('hidden'); for (const id of ['#inv', '#pause', '#result']) $(id).classList.add('hidden'); $('#menu').classList.remove('ingame');
    this.view.clear(); this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.renderer.setClearColor(0x000000);
  }

  // ---------------------------------------------------------------- input
  bind() {
    const on = (t, f, o) => { this._h = this._h || []; window.addEventListener(t, f, o); this._h.push([t, f, o]); };
    on('keydown', (e) => this.onKey(e, true)); on('keyup', (e) => this.onKey(e, false));
    on('mousedown', (e) => this.onMouseDown(e)); on('mouseup', (e) => this.onMouseUp(e));
    on('mousemove', (e) => this.onMouseMove(e)); on('wheel', (e) => { if (this.invOpen) return; this.setSlot((this.slot + (e.deltaY > 0 ? 1 : 8)) % 9); }, { passive: true });
    on('contextmenu', (e) => e.preventDefault()); on('resize', () => this.resize()); on('blur', () => { this.keys = {}; this.lmb = false; if (this.rmb) this.onMouseUp({ button: 2 }); });
    this._plc = () => this.onLockChange(); document.addEventListener('pointerlockchange', this._plc);
    $('#btn-resume').onclick = () => this.lock(); $('#btn-quit').onclick = () => { this.net.send({ t: 'quit' }); $('#pause').classList.add('hidden'); };
    $('#btn-res-back').onclick = () => this.app.leaveMatch();
  }
  unbind() { for (const [t, f, o] of this._h || []) window.removeEventListener(t, f, o); this._h = []; document.removeEventListener('pointerlockchange', this._plc); }
  lock() { initCanvasLock(this.renderer.domElement); $('#pause').classList.add('hidden'); }
  get locked() { return document.pointerLockElement === this.renderer.domElement; }
  onLockChange() {
    if (!this.running) return;
    if (this.locked) { $('#pause').classList.add('hidden'); }
    else if (this.state !== 'over' && !this.invOpen) { $('#pause h2').textContent = 'Spiel pausiert'; $('#pause p').textContent = 'Der Kampf läuft weiter!'; $('#btn-resume').textContent = 'Zurück zum Spiel'; $('#pause').classList.remove('hidden'); }
    else if (!this.invOpen && this.state !== 'over') $('#pause').classList.remove('hidden');
  }
  onKey(e, down) {
    const c = e.code;
    if (['Space', 'Tab', 'F3', 'F5', 'ArrowUp', 'ArrowDown'].includes(c)) e.preventDefault();
    if (down && !e.repeat) {
      if (c === 'KeyE' && this.state !== 'over') { this.toggleInv(); return; }
      if (c === 'F3') { this.opts.debug = !this.opts.debug; $('#dbg').style.display = this.opts.debug ? 'block' : 'none'; }
      if (c === 'F5') { this.camMode = (this.camMode + 1) % 3; }
      if (c.startsWith('Digit') && c[5] >= '1' && c[5] <= '9') { const n = +c[5] - 1; if (this.invOpen) { if (this.hoverSlot != null && !this.cursor) { const t = this.inv[this.hoverSlot]; this.inv[this.hoverSlot] = this.inv[n]; this.inv[n] = t; sfx.click(); this.refreshInv(); this.refreshHotbar(); } } else this.setSlot(n); }
      if (c === 'KeyW') { const n = performance.now(); if (n - this.lastW < 300) this.sprintLatch = true; this.lastW = n; }
    }
    if (c === 'KeyW' && !down) this.sprintLatch = false;
    this.keys[c] = down;
  }
  onMouseMove(e) {
    if (!this.locked || this.invOpen) { if (this.invOpen) { const cu = $('#inv-cursor'), tp = $('#inv-tip'); cu.style.left = e.clientX - 15 + 'px'; cu.style.top = e.clientY - 15 + 'px'; tp.style.left = e.clientX + 14 + 'px'; tp.style.top = e.clientY - 28 + 'px'; } return; }
    const s = 0.0022 * this.opts.sens;
    this.yaw -= e.movementX * s; this.pitch -= e.movementY * s; this.pitch = Math.max(-1.553, Math.min(1.553, this.pitch));
  }
  onMouseDown(e) {
    if (!this.running || this.invOpen) return;
    if (!this.locked) { if (this.state !== 'over' && e.target === this.renderer.domElement) this.lock(); return; }
    if (e.button === 0) { this.lmb = true; this.attackClick(); }
    if (e.button === 2) { this.rmb = true; this.startUse(); }
  }
  onMouseUp(e) {
    if (e.button === 0) { this.lmb = false; this.resetMine(); }
    if (e.button === 2) { this.rmb = false; this.stopUse(); }
  }
  setSlot(i) { if (i === this.slot) return; this.slot = i; this.cancelUse(); this.refreshHotbar(); this.showTip(); }
  held() { return this.inv[this.slot]; }
  showTip() { const h = this.held(); const t = $('#tip'); t.textContent = h ? ITEMS[h.id].n : ''; t.style.opacity = 1; clearTimeout(this._tt); this._tt = setTimeout(() => (t.style.opacity = 0), 1800); }

  // ---------------------------------------------------------------- geometry helpers
  eyePos() { return [this.me.x, this.me.y + this.eyeH, this.me.z]; }
  dir() { const cp = Math.cos(this.pitch); return [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp]; }
  oppBox(g = 0.1) { return playerBox({ x: this.opp.x, y: this.opp.y, z: this.opp.z }, g); }
  get live() { return this.state === 'live'; }
  get canAct() { return this.live && this.locked && !this.invOpen && this.me.hp > 0; }

  // ---------------------------------------------------------------- actions
  attackClick() {
    if (!this.canAct) return;
    this.hand.startSwing(); sfx.swing(); this.net.send({ t: 'sw' }); this.selfSwing = 0; this.lastAtkTick = this.tickN;
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.dir();
    const bh = raycast(this.world, ex, ey, ez, dx, dy, dz, 5);
    const bd = bh ? bh.dist : 99;
    let best = null, bestD = 99;
    const od = rayAABB(ex, ey, ez, dx, dy, dz, this.oppBox(0.1), 5);
    if (od >= 0 && !this.opp.dead) { best = 'p'; bestD = od; }
    for (const [id, e] of this.ents) if (e.k === 'crystal') {
      const p = e.obj.position, b = [p.x - 0.9, p.y - 1.0, p.z - 0.9, p.x + 0.9, p.y + 1.0, p.z + 0.9], d = rayAABB(ex, ey, ez, dx, dy, dz, b, 4.6);
      if (d >= 0 && d < bestD) { best = 'c' + id; bestD = d; }
    }
    if (best && bestD < bd) {
      if (best === 'p') this.net.send({ t: 'atk' }); else this.net.send({ t: 'atkc', id: +best.slice(1) });
      this.lmbMining = false;
    } else this.lmbMining = true;
  }
  resetMine() { this.mine = null; this.crack.visible = false; }
  updateMining(dt) {
    if (!this.mode.build || !this.lmb || !this.canAct || !this.lmbMining) { if (this.mine) this.resetMine(); return; }
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.dir(), h = raycast(this.world, ex, ey, ez, dx, dy, dz, 5);
    if (!h || breakTime(h.id) === Infinity) { this.resetMine(); return; }
    if (!this.mine || this.mine.x !== h.x || this.mine.y !== h.y || this.mine.z !== h.z) this.mine = { x: h.x, y: h.y, z: h.z, id: h.id, p: 0, s: 0 };
    this.mine.p += dt / breakTime(h.id); this.mine.s += dt;
    if (this.mine.s > 0.25) { this.mine.s = 0; this.hand.startSwing(); sfx.step(); }
    this.crack.visible = true; this.crack.position.set(h.x + 0.5, h.y + 0.5, h.z + 0.5); this.crack.userData.set(Math.floor(this.mine.p * 10));
    if (this.mine.p >= 1) { this.breakBlock(h.x, h.y, h.z, h.id); this.resetMine(); this.lmbMining = true; }
  }
  blockColors(id) { const t = tileCanvases[faceTile(id, 2)]; const d = t.getContext('2d').getImageData(0, 0, 16, 16).data, out = []; for (let i = 0; i < 6; i++) { const k = (Math.floor(Math.random() * 256)) * 4; out.push(`rgb(${d[k]},${d[k + 1]},${d[k + 2]})`); } return out; }
  breakBlock(x, y, z, id) {
    this.view.setBlock(x, y, z, 0); this.net.send({ t: 'blk', x, y, z, id: 0 });
    this.parts.spawn(x + 0.5, y + 0.5, z + 0.5, 14, this.blockColors(id), { speed: 4, size: 0.18, life: 0.7 }); sfx.breakb();
  }
  startUse() {
    if (!this.canAct) return;
    const h = this.held(); if (!h) return; const it = ITEMS[h.id];
    switch (it.t) {
      case 'food': this.using = 'eat'; this.useT = 0; break;
      case 'bow': if (this.countItem('arrow')) { this.using = 'bow'; this.useT = 0; } else this.msg('Keine Pfeile!'); break;
      case 'weapon': if (h.id.includes('sword') && !this.mode.cooldown) { this.using = 'block'; } break;
      case 'block': this.placeBlock(); this.using = 'place'; this.useT = 0; break;
      case 'pot': case 'pearl': this.throwItem(it); break;
      case 'crystal': this.placeCrystal(); this.using = 'crystal'; this.useT = 0; break;
    }
  }
  stopUse() {
    if (this.using === 'bow' && this.useT >= 3) this.shoot();
    this.using = null; this.useT = 0;
  }
  cancelUse() { this.using = null; this.useT = 0; }
  useTick() {
    if (!this.using) return;
    if (!this.canAct) { this.cancelUse(); return; }
    const h = this.held(); if (!h) { this.cancelUse(); return; }
    this.useT++;
    if (this.using === 'eat') { if (this.useT % 4 === 0) sfx.eat(); if (this.useT >= 32) { this.net.send({ t: 'eat' }); this.me.food = Math.min(20, this.me.food + ITEMS[h.id].food); this.consume(this.slot); sfx.burp(); this.using = null; this.useT = 0; this.refreshStatus(); } }
    else if (this.using === 'place' && this.useT >= 4) { this.useT = 0; this.placeBlock(); }
    else if (this.using === 'crystal' && this.useT >= 5) { this.useT = 0; this.placeCrystal(); }
  }
  countItem(id) { let n = 0; for (const s of this.inv) if (s && s.id === id) n += s.n; return n; }
  consume(i, n = 1) { const s = this.inv[i]; if (!s) return; s.n -= n; if (s.n <= 0) this.inv[i] = null; this.refreshHotbar(); if (this.invOpen) this.refreshInv(); }
  consumeId(id) { for (let i = 0; i < 36; i++) if (this.inv[i] && this.inv[i].id === id) { this.consume(i); return true; } return false; }
  placeBlock() {
    const h = this.held(); if (!h || !this.mode.build) { if (!this.mode.build) this.msg('Hier darf nicht gebaut werden.'); return; }
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.dir(), r = raycast(this.world, ex, ey, ez, dx, dy, dz, 5);
    if (!r) return;
    const x = r.x + r.nx, y = r.y + r.ny, z = r.z + r.nz;
    if (!this.world.inb(x, y, z) || y >= this.world.sy - 2 || this.world.get(x, y, z)) return;
    const hit = (b) => x + 1 > b[0] && x < b[3] && y + 1 > b[1] && y < b[4] && z + 1 > b[2] && z < b[5];
    if (hit(playerBox(this.me)) || hit(this.oppBox(0))) return;
    const id = ITEMS[h.id].b;
    this.view.setBlock(x, y, z, id); this.net.send({ t: 'blk', x, y, z, id }); this.consume(this.slot); this.hand.startSwing(); sfx.place();
  }
  placeCrystal() {
    if (this.mode.id !== 'crystal') return;
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.dir(), r = raycast(this.world, ex, ey, ez, dx, dy, dz, 5.5);
    if (!r || (r.id !== 9 && r.id !== 10) || this.world.get(r.x, r.y + 1, r.z) || this.world.get(r.x, r.y + 2, r.z)) return;
    this.net.send({ t: 'cp', x: r.x, y: r.y, z: r.z }); this.consume(this.slot); this.hand.startSwing(); sfx.place();
  }
  throwItem(it) {
    if (this.cool > this.tickN) return; const h = this.held(); const [dx, dy, dz] = this.dir();
    this.net.send({ t: 'throw', k: h.id, dx, dy, dz }); this.cool = this.tickN + (it.t === 'pearl' ? 20 : 3); this.consume(this.slot); this.hand.startSwing(); sfx.swing();
  }
  shoot() {
    let f = this.useT / 20; f = Math.min(1, (f * f + f * 2) / 3); if (f < 0.1) return; if (!this.consumeId('arrow')) return;
    const [dx, dy, dz] = this.dir(); this.net.send({ t: 'shoot', dx, dy, dz, p: f }); sfx.bow();
  }
  msg(t) { const e = $('#msg'); e.textContent = t; clearTimeout(this._mt); this._mt = setTimeout(() => (e.textContent = ''), 2000); }

  // ---------------------------------------------------------------- inventory ui
  toggleInv() {
    this.invOpen = !this.invOpen; $('#inv').classList.toggle('hidden', !this.invOpen);
    if (this.invOpen) { if (document.pointerLockElement) document.exitPointerLock(); this.lmb = false; this.refreshInv(); }
    else { if (this.cursor) { this.putCursorBack(); } $('#inv-cursor').style.display = 'none'; this.lock(); this.refreshHotbar(); }
  }
  putCursorBack() { for (let i = 0; i < 36 && this.cursor; i++) if (!this.inv[i]) { this.inv[i] = this.cursor; this.cursor = null; } }
  refreshInv() {
    const root = $('#inv .invwin'); root.innerHTML = '';
    const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
    const a = ARMORS[this.mode.armor], pieces = ['helmet', 'chest', 'legs', 'boots'], names = ['Helm', 'Brustpanzer', 'Hose', 'Schuhe'];
    const top = mk('div', 'invtop');
    const armorCol = mk('div', 'invcol');
    pieces.forEach((pc, i) => { const d = mk('div', 'slot'); if (a.mat) { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(armorIcon(pc, a.mat), 0, 0, 32, 32); d.appendChild(c); d.onmouseenter = (e) => this.tip(`${names[i]} (${a.mat})`, 'Rüstung des Modus'); d.onmouseleave = () => this.tip(null); } armorCol.appendChild(d); });
    const prev = mk('canvas', 'preview'); prev.width = 150; prev.height = 176; this.drawPreview(prev, a);
    const craft = mk('div', 'invcol'); craft.appendChild(mk('h4', '', 'Handwerk'));
    const row = mk('div', 'craftrow'); const grid = mk('div', 'craft'); for (let i = 0; i < 4; i++) grid.appendChild(mk('div', 'slot')); row.appendChild(grid); row.appendChild(mk('span', 'arrowicon', '➜')); row.appendChild(mk('div', 'slot')); craft.appendChild(row);
    top.append(armorCol, prev, craft); root.appendChild(top);
    const slot = (i) => {
      const d = slotEl(this.inv[i]); d.onclick = (e) => this.slotClick(i, e.shiftKey); d.oncontextmenu = (e) => { e.preventDefault(); this.slotRight(i); };
      d.onmouseenter = () => { this.hoverSlot = i; const s = this.inv[i]; if (s) this.tip(ITEMS[s.id].n, this.itemInfo(s.id)); }; d.onmouseleave = () => { this.hoverSlot = null; this.tip(null); }; return d;
    };
    root.appendChild(mk('h4', '', 'Inventar')); const g1 = mk('div', 'invgrid'); for (let i = 9; i < 36; i++) g1.appendChild(slot(i)); root.appendChild(g1);
    root.appendChild(mk('div', 'gap')); const g2 = mk('div', 'invgrid'); for (let i = 0; i < 9; i++) g2.appendChild(slot(i)); root.appendChild(g2);
    const cu = $('#inv-cursor'); cu.innerHTML = ''; if (this.cursor) { cu.appendChild(iconEl(this.cursor.id)); if (this.cursor.n > 1) { const n = document.createElement('span'); n.className = 'n'; n.textContent = this.cursor.n; cu.appendChild(n); } cu.style.display = 'block'; } else cu.style.display = 'none';
  }
  itemInfo(id) { const it = ITEMS[id]; if (it.t === 'weapon') return `Angriffsschaden ${this.mode.cooldown ? it.d19 : it.d18}`; if (it.t === 'food') return 'Stellt Hunger wieder her'; if (it.t === 'block') return 'Platzierbarer Block'; return ''; }
  tip(name, sub) { const t = $('#inv-tip'); if (!name) { t.style.display = 'none'; return; } t.innerHTML = name + (sub ? `<small>${sub}</small>` : ''); t.style.display = 'block'; }
  drawPreview(c, a) {
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#161616'; g.fillRect(0, 0, c.width, c.height);
    const skin = this.selfModel.mat.map.image, S = 5, ox = 50, oy = 8;
    const part = (sx, sy, sw, sh, dx, dy) => g.drawImage(skin, sx, sy, sw, sh, ox + dx * S, oy + dy * S, sw * S, sh * S);
    part(8, 8, 8, 8, 4, 0); part(20, 20, 8, 12, 4, 8); part(44, 20, 4, 12, 0, 8); part(36, 52, 4, 12, 12, 8); part(4, 20, 4, 12, 4, 20); part(20, 52, 4, 12, 8, 20);
    if (a.mat) { const col = { diamond: '74,237,213', iron: '220,220,225', leather: '160,100,60' }[a.mat]; g.fillStyle = `rgba(${col},0.78)`; const r = (x, y, w, h) => g.fillRect(ox + x * S, oy + y * S, w * S, h * S); r(4, 0, 8, 3); r(3, 8, 10, 12); r(-0.5, 8, 4.5, 4); r(12, 8, 4.5, 4); r(4, 20, 8, 8); r(4, 28, 8, 4); }
  }
  slotRight(i) {
    const s = this.inv[i], c = this.cursor;
    if (!c && s) { const take = Math.ceil(s.n / 2); this.cursor = { id: s.id, n: take }; s.n -= take; if (s.n <= 0) this.inv[i] = null; }
    else if (c && (!s || (s.id === c.id && s.n < ITEMS[s.id].stack))) { if (!s) this.inv[i] = { id: c.id, n: 1 }; else s.n++; c.n--; if (c.n <= 0) this.cursor = null; }
    sfx.click(); this.refreshInv(); this.refreshHotbar();
  }
  slotClick(i, shift) {
    const s = this.inv[i], c = this.cursor;
    if (shift && s && !c) { // quick-move between hotbar and inventory
      const range = i < 9 ? [9, 36] : [0, 9]; let n = s.n;
      for (let j = range[0]; j < range[1] && n > 0; j++) { const t = this.inv[j]; if (t && t.id === s.id && t.n < ITEMS[s.id].stack) { const m = Math.min(n, ITEMS[s.id].stack - t.n); t.n += m; n -= m; } }
      for (let j = range[0]; j < range[1] && n > 0; j++) if (!this.inv[j]) { this.inv[j] = { id: s.id, n }; n = 0; }
      if (n <= 0) this.inv[i] = null; else s.n = n;
    }
    else if (!c) { this.cursor = s; this.inv[i] = null; }
    else if (!s) { this.inv[i] = c; this.cursor = null; }
    else if (s.id === c.id && ITEMS[s.id].stack > 1) { const m = Math.min(ITEMS[s.id].stack - s.n, c.n); s.n += m; c.n -= m; if (c.n <= 0) this.cursor = null; }
    else { this.inv[i] = c; this.cursor = s; }
    sfx.click(); this.tip(null); this.refreshInv(); this.refreshHotbar();
  }

  // ---------------------------------------------------------------- hud
  buildHud() {
    const sc = $('#score');
    this.refreshHotbar(); this.refreshStatus(); this.refreshScore();
    $('#cd').style.display = this.mode.cooldown ? 'block' : 'none'; $('#dbg').style.display = this.opts.debug ? 'block' : 'none'; sc.style.display = 'block';
  }
  refreshScore() {
    const i = this.info, m = this.mode;
    $('#score').innerHTML = m.boxing ? `${m.name} · ${i.me.name} <b style="color:#55ff55">${this.hits[this.you]}</b> : <b style="color:#ff5555">${this.hits[1 - this.you]}</b> ${i.opp.name} <span class="dim">(Erster auf ${BOXING_HITS})</span>`
      : `${m.name} · ${i.me.name} <b style="color:#55ff55">${this.scores[this.you]}</b> : <b style="color:#ff5555">${this.scores[1 - this.you]}</b> ${i.opp.name} <span class="dim">(Erster auf ${m.rounds})</span>`;
  }
  refreshHotbar() {
    const hb = $('#hotbar'); hb.innerHTML = '';
    for (let i = 0; i < 9; i++) hb.appendChild(slotEl(this.inv[i], i === this.slot ? 'sel' : ''));
  }
  refreshStatus() {
    const fill = (id, n, mk) => { const el = $(id); el.innerHTML = ''; for (let i = 0; i < n; i++) el.appendChild(mk(i)); };
    const hp = this.me.hp, ab = this.me.abs, fd = this.me.food, a = ARMORS[this.mode.armor].pts;
    fill('#hearts', 10, (i) => copyCanvas(hudIcon('heart', hp >= 2 * i + 2 ? 'full' : hp >= 2 * i + 1 ? 'half' : 'empty')));
    fill('#abs', ab > 0 ? Math.ceil(ab / 2) : 0, (i) => copyCanvas(hudIcon('abs', ab >= 2 * i + 2 ? 'full' : 'half')));
    fill('#food', 10, (i) => copyCanvas(hudIcon('food', fd >= 2 * i + 2 ? 'full' : fd >= 2 * i + 1 ? 'half' : 'empty')));
    fill('#armor', a ? 10 : 0, (i) => copyCanvas(hudIcon('armor', a >= 2 * i + 2 ? 'full' : a >= 2 * i + 1 ? 'half' : 'empty')));
    $('#hearts').classList.toggle('low', hp <= 6);
    this._hudKey = hp + '|' + ab + '|' + fd;
  }
  floatText(txt, cls, pos) {
    const v = pos.clone().project(this.camera); if (v.z > 1) return;
    const d = document.createElement('div'); d.textContent = txt; d.className = cls || '';
    d.style.left = (v.x * 0.5 + 0.5) * innerWidth + 'px'; d.style.top = (-v.y * 0.5 + 0.5) * innerHeight + 'px'; $('#floats').appendChild(d); setTimeout(() => d.remove(), 1000);
  }
  big(t, sub = '', col = '#fff', ms = 1400) { const b = $('#big'); b.textContent = t; b.style.color = col; $('#sub').textContent = sub; clearTimeout(this._bt); if (ms) this._bt = setTimeout(() => { b.textContent = ''; $('#sub').textContent = ''; }, ms); }

  // ---------------------------------------------------------------- network
  handle(m) {
    switch (m.t) {
      case 'round': return this.onRound(m);
      case 'go': this.state = 'live'; this.big('KÄMPFE!', '', '#ffff55', 900); sfx.go(); break;
      case 'o': return this.onOpp(m);
      case 'e': return this.onEnts(m.l);
      case 'sw': this.opp.swing = 0; break;
      case 'hit': return this.onHit(m);
      case 'hp': this.me.hp = m.hp; this.me.abs = m.abs; this.refreshStatus(); break;
      case 'kb': { const me = this.me; me.vx = me.vx * 0.5 + m.hx; me.vz = me.vz * 0.5 + m.hz; me.vy = Math.min(m.vy, me.vy * 0.5 + m.vy); me.og = false; break; }
      case 'kbadd': { const me = this.me; me.vx += m.x; me.vz += m.z; me.vy = Math.max(me.vy, m.y); me.og = false; break; }
      case 'slow': this.me.vx *= 0.6; this.me.vz *= 0.6; this.me.sprint = false; this.sprintLatch = false; break;
      case 'tp': Object.assign(this.me, { x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0 }); this.prev = { x: m.x, y: m.y, z: m.z }; sfx.pearl(); this.parts.spawn(m.x, m.y + 1, m.z, 24, ['#a020f0', '#6a00c0', '#d070ff'], { speed: 4, size: 0.1 }); break;
      case 'resumed': if (m.hp != null) this.me.hp = m.hp; if (m.abs != null) this.me.abs = m.abs; this.refreshStatus(); break;
      case 'fx': this.me.speed = 2; this.me.speedT = m.speed; break;
      case 'dead': return this.onDead(m);
      case 're': this.scores = m.scores.slice(); this.refreshScore(); break;
      case 'end': return this.onEnd(m);
      case 'blk': if (this.world.get(m.x, m.y, m.z) !== m.id) this.view.setBlock(m.x, m.y, m.z, m.id); break;
      case 'boom': this.onBoom(m); break;
      case 'splash': { const c = m.k === 'pot_health' ? ['#ff2030', '#ff8088', '#ffffff'] : ['#6ad0e8', '#d0f6ff', '#ffffff']; this.parts.spawn(m.x, m.y, m.z, 40, c, { speed: 5, size: 0.12, life: 0.8 }); sfx.splash(); break; }
      case 'totem': this.onTotem(m); break;
      case 'ding': sfx.ding(); break;
    }
  }
  onRound(m) {
    const b = buildMap(this.info.map, this.info.seed); this.world = b.world; this.view.load(this.world);
    const me = this.me; Object.assign(me, { x: m.spawn[0], y: m.spawn[1], z: m.spawn[2], vx: 0, vy: 0, vz: 0, og: true, sprint: false, hp: 20, abs: 0, food: 20, speed: 0, speedT: 0, jt: 0 });
    this.prev = { x: me.x, y: me.y, z: me.z }; this.yaw = m.spawn[3]; this.pitch = 0;
    this.inv = m.kit.map((s) => (s ? { ...s } : null)); this.slot = 0; this.cursor = null; this.using = null;
    this.scores = m.scores.slice(); if (m.hits) this.hits = m.hits.slice();
    for (const e of this.ents.values()) this.scene.remove(e.obj); this.ents.clear();
    Object.assign(this.opp, { dead: false, deadT: 0, hp: 20, abs: 0, init: false }); this.oppModel.root.rotation.z = 0; this.oppModel.hurt = 0;
    this.state = 'countdown'; this.cdEnd = performance.now() + m.countdown * 1000; this.lastCount = 0;
    this.nametag.userData.draw(20, 0);
    $('#hud').style.display = 'block'; $('#hurtfx').style.opacity = 0;
    this.refreshHotbar(); this.refreshStatus(); this.refreshScore(); this.hand.setItem(null); this.showTip();
    if (!m.first) this.msg(`Runde ${m.n}`);
    if (this.invOpen) this.toggleInv();
    if (!this.locked && this.running) {
      $('#pause h2').textContent = m.first ? 'Gegner gefunden!' : 'Nächste Runde'; $('#pause p').textContent = 'Klicke, um die Maus einzufangen.';
      $('#btn-resume').textContent = m.first ? "Los geht's!" : 'Weiter'; $('#pause').classList.remove('hidden');
    }
  }
  onOpp(m) {
    const o = this.opp;
    const dd = Math.hypot(m.x - o.tx, m.z - o.tz);
    o.tx = m.x; o.ty = m.y; o.tz = m.z; o.tyaw = m.yw; o.tpitch = m.pt; o.sn = m.sn; o.bl = m.bl; o.sp = m.sp; o.og = m.og;
    o.speed = lerp(o.speed, o.init ? dd : 0, 0.5);
    if (m.h !== o.h) { o.h = m.h; this.oppModel.setHeld(m.h); }
    if (!o.init) { o.x = m.x; o.y = m.y; o.z = m.z; o.yaw = m.yw; o.pitch = m.pt; o.init = true; }
    if (m.hp !== o.hp || m.ab !== o.abs) { o.hp = m.hp; o.abs = m.ab; this.nametag.userData.draw(o.hp, o.abs); }
  }
  onEnts(list) {
    const seen = new Set();
    for (const [id, k, x, y, z] of list) {
      seen.add(id); let e = this.ents.get(id);
      if (!e) {
        let obj; if (k === 'arrow') obj = makeArrow(); else if (k === 'crystal') obj = makeCrystal(); else obj = makeSpriteIcon(k === 'pearl' ? 'pearl' : k, 0.4);
        obj.position.set(x, y + (k === 'crystal' ? 1 : 0), z); this.scene.add(obj); e = { obj, k, t: new THREE.Vector3() }; this.ents.set(id, e);
        if (k === 'crystal') sfx.place();
      }
      e.t.set(x, y + (k === 'crystal' ? 1 : 0), z);
    }
    for (const [id, e] of this.ents) if (!seen.has(id)) { this.scene.remove(e.obj); this.ents.delete(id); }
  }
  onHit(m) {
    if (m.hits) { this.hits = m.hits.slice(); this.refreshScore(); }
    const mine = m.v === this.you;
    const taken = m.taken ?? m.dmg;
    if (mine) {
      if (m.hp !== undefined && m.hp !== null && !this.mode.boxing && !this.mode.noDamage) { this.me.hp = m.hp; this.refreshStatus(); }
      this.hurtT = 0.4; this.shake = 0.4; $('#hurtfx').style.opacity = 1; setTimeout(() => ($('#hurtfx').style.opacity = 0), 160); sfx.hurt(); this.selfModel.hurt = 0.4;
      if (taken > 0) this.floatText('-' + (Math.round(taken * 10) / 10), m.crit ? 'crit' : '', new THREE.Vector3(this.me.x, this.me.y + 1.1, this.me.z));
    } else {
      const o = this.opp; this.oppModel.hurt = 0.4; this.oppModel.root.visible = true;
      this.parts.spawn(o.x, o.y + 1.1, o.z, m.crit ? 14 : 8, m.crit ? ['#ffffff', '#ffe040', '#ffd0a0'] : ['#c01010', '#ff3030'], { speed: m.crit ? 6 : 3, size: 0.09 });
      m.crit ? sfx.crit() : sfx.hit();
      if (taken > 0) this.floatText('-' + (Math.round(taken * 10) / 10), m.crit ? 'crit' : '', new THREE.Vector3(o.x, o.y + 2.2, o.z));
      if (m.hp !== undefined && m.hp !== null) { o.hp = m.hp; this.nametag.userData.draw(o.hp, o.abs); }
    }
  }
  onDead(m) {
    if (m.v === this.you) { this.big('Du wurdest besiegt!', m.by ? `von ${m.by}` : '', '#ff5555', 0); this.me.hp = 0; this.refreshStatus(); this.using = null; sfx.lose(); }
    else { this.opp.dead = true; this.big(m.by === this.info.me.name ? 'Treffer versenkt!' : 'Gegner besiegt!', '', '#55ff55', 0); sfx.pop(); }
    this.state = 'between';
  }
  onBoom(m) {
    sfx.boom(); this.parts.spawn(m.x, m.y, m.z, 50, ['#ffcc40', '#ff8020', '#808080', '#303030', '#ffffff'], { speed: 9, size: 0.2, life: 0.9, up: 1.2 });
    const d = Math.hypot(m.x - this.me.x, m.y - this.me.y, m.z - this.me.z); this.shake = Math.max(this.shake, Math.max(0, 1 - d / 14) * 0.9);
  }
  onTotem(m) {
    sfx.totem(); const who = m.v === this.you ? this.me : this.opp;
    this.parts.spawn(who.x, who.y + 1.2, who.z, 40, ['#60ff60', '#ffe040', '#ffffff'], { speed: 6, size: 0.1, life: 0.9 });
    if (m.v === this.you) { this.consumeId('totem'); const t = $('#totemfx'); t.innerHTML = ''; t.appendChild(copyCanvas(itemIcon('totem'))); t.classList.remove('hidden'); t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; setTimeout(() => t.classList.add('hidden'), 1000); }
  }
  onEnd(m) {
    this.state = 'over'; this.using = null; this.rmb = this.lmb = false; $('#big').textContent = ''; $('#sub').textContent = '';
    if (document.pointerLockElement) document.exitPointerLock(); $('#pause').classList.add('hidden'); $('#inv').classList.add('hidden'); this.invOpen = false;
    const won = m.won; const t = $('#res-title'); t.textContent = won ? 'SIEG!' : 'NIEDERLAGE'; t.className = won ? 'win' : 'lose';
    const why = { forfeit: 'Aufgabe / Verbindung getrennt', hits: `${BOXING_HITS} Treffer erreicht` }[m.reason] || '';
    $('#res-sub').innerHTML = (this.mode.boxing ? `Treffer ${m.hits[this.you]} : ${m.hits[1 - this.you]}` : `Runden ${m.scores[this.you]} : ${m.scores[1 - this.you]}`) + (why ? `<br><span class="dim">${why}</span>` : '');
    $('#res-elo').innerHTML = m.ranked ? `ELO: <b style="color:${m.delta >= 0 ? '#55ff55' : '#ff5555'}">${m.delta >= 0 ? '+' : ''}${m.delta}</b> → ${m.elo}` : '<span class="dim">Ungewertetes Match</span>';
    $('#result').classList.remove('hidden'); won ? sfx.win() : sfx.lose();
  }

  // ---------------------------------------------------------------- simulation (20 Hz)
  tick() {
    this.tickN++;
    const me = this.me; this.prev.x = me.x; this.prev.y = me.y; this.prev.z = me.z;
    const active = this.live && this.locked && !this.invOpen && me.hp > 0;
    let f = 0, s = 0, jump = false, sneak = false;
    if (active) {
      f = (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0); s = (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0);
      jump = !!this.keys.Space; sneak = !!(this.keys.KeyC || this.keys.ControlLeft);
    }
    const slowUse = this.using === 'eat' || this.using === 'bow' || this.using === 'block';
    if (f <= 0 || sneak || me.food <= 6 || slowUse) { me.sprint = false; if (f <= 0) this.sprintLatch = false; }
    else if (this.keys.ShiftLeft || this.keys.ShiftRight || this.sprintLatch) me.sprint = true;
    if (me.sprint && (me.hitX || me.hitZ)) { me.sprint = false; this.sprintLatch = false; }
    if (slowUse) { f *= 0.2; s *= 0.2; }
    me.yaw = this.yaw; this.sneak = sneak;
    const wasOg = me.og, vyBefore = me.vy;
    if (this.state === 'countdown' || this.state === 'over') { me.vx = me.vz = 0; }
    tickPlayer(this.world, me, { f, s, jump, sneak });
    if (me.og && !wasOg && vyBefore < -0.3) sfx.land();
    if (jump && wasOg && !me.og) sfx.jump();
    if (this.opp.init && !this.opp.dead && Math.abs(me.y - this.opp.y) < 1.8) { // players push each other apart
      const dx = me.x - this.opp.x, dz = me.z - this.opp.z, d = Math.hypot(dx, dz);
      if (d < 0.6) { const nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0, k = Math.min(0.15, (0.6 - d) * 0.5); if (!overlapsSolid(this.world, me.x + nx * k, me.y, me.z + nz * k)) { me.x += nx * k; me.z += nz * k; } }
    }
    if (me.speedT > 0 && --me.speedT === 0) me.speed = 0;
    if (me.sprint && this.tickN % 20 === 0) me.food = Math.max(0, me.food - 0.15);
    const sp = Math.hypot(me.x - this.prev.x, me.z - this.prev.z);
    this.mspeed = sp; if (me.og) { this.stepAcc += sp; if (this.stepAcc > 1.9) { this.stepAcc = 0; sfx.step(); } }
    this.useTick();
    this.cdProg = this.mode.cooldown ? Math.min(1, (this.tickN - this.lastAtkTick) / 12) : 1;
    this.net.send({ t: 'pos', x: me.x, y: me.y, z: me.z, yw: this.yaw, pt: this.pitch, og: me.og ? 1 : 0, sn: sneak ? 1 : 0, sp: me.sprint ? 1 : 0, sl: this.slot, h: this.held() ? this.held().id : null, bl: this.using === 'block' ? 1 : 0 });
    if (this._hudKey !== me.hp + '|' + me.abs + '|' + me.food && Math.floor(me.food) !== this._lastFood) { this._lastFood = Math.floor(me.food); this.refreshStatus(); }
  }

  // ---------------------------------------------------------------- frame
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.hand.resize(w / h, 70); }
  frame(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
    let dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    this.acc += dt * 1000; let n = 0; while (this.acc >= 50 && n++ < 5) { this.acc -= 50; this.tick(); } if (this.acc > 200) this.acc = 0;
    const alpha = this.acc / 50, me = this.me;
    // interpolated own position
    const px = lerp(this.prev.x, me.x, alpha), py = lerp(this.prev.y, me.y, alpha), pz = lerp(this.prev.z, me.z, alpha);
    this.eyeH = lerp(this.eyeH, this.sneak ? 1.54 : EYE, Math.min(1, dt * 14));
    // countdown
    if (this.state === 'countdown') { const left = Math.ceil((this.cdEnd - now) / 1000); if (left > 0 && left !== this.lastCount) { this.lastCount = left; this.big(String(left), '', '#fff', 0); sfx.count(); } }
    this.updateMining(dt);
    this.updateOpp(dt);
    this.updateEnts(dt);
    // hand / items
    const h = this.held(); this.hand.setItem(h ? h.id : null);
    this.bobAmt = lerp(this.bobAmt, me.og ? Math.min(1, (this.mspeed || 0) / 0.2) : 0, Math.min(1, dt * 10)); this.walkDist += (this.mspeed || 0) * 20 * dt * 1.7;
    const drawF = this.using === 'bow' ? Math.min(1, this.useT / 20) : 0;
    this.hand.update(dt, { bob: this.walkDist, bobAmt: this.bobAmt, eating: this.using === 'eat', eatT: this.useT / 20, blocking: this.using === 'block', draw: drawF, hurt: this.hurtT > 0.25 });
    // self model (third person)
    const sm = this.selfModel; sm.root.position.set(px, py, pz); sm.root.rotation.y = this.yaw; sm.setHeld(h ? h.id : null);
    if (this.selfSwing !== undefined && this.selfSwing >= 0) { this.selfSwing += dt * 4.5; if (this.selfSwing >= 1) this.selfSwing = -1; }
    sm.update({ dt, speed: this.mspeed || 0, sneak: this.sneak, swing: this.selfSwing ?? -1, blocking: this.using === 'block', eating: this.using === 'eat', draw: drawF > 0, pitch: this.pitch, held: !!h });
    sm.root.visible = this.camMode !== 0; this.hand.arm.parent.visible = this.camMode === 0;
    // camera
    const [dx, dy, dz] = this.dir(), ex = px, ey = py + this.eyeH, ez = pz;
    this.hurtT = Math.max(0, this.hurtT - dt); this.shake = Math.max(0, this.shake - dt * 1.5);
    const cam = this.camera;
    if (this.camMode === 0) cam.position.set(ex, ey, ez);
    else { const k = this.camMode === 1 ? -3.8 : 3.8; cam.position.set(ex + dx * k, ey + dy * k + 0.2, ez + dz * k); }
    cam.rotation.order = 'YXZ'; cam.rotation.set(this.camMode === 2 ? -this.pitch : this.pitch, this.yaw + (this.camMode === 2 ? Math.PI : 0), (this.hurtT > 0 ? Math.sin(this.hurtT * 20) * 0.06 * (this.hurtT / 0.4) : 0) + (this.state === 'between' && me.hp <= 0 ? 0.5 : 0));
    if (this.dbgCam) { const d = this.dbgCam; cam.position.set(d.x, d.y, d.z); cam.rotation.set(d.pitch, d.yaw, 0); this.sky.update(0, cam.position); }
    if (this.shake > 0) { cam.position.x += (Math.random() - 0.5) * this.shake * 0.2; cam.position.y += (Math.random() - 0.5) * this.shake * 0.2; }
    const tf = this.opts.fov * (me.sprint ? 1.1 : 1) * (1 + 0.04 * (me.speed || 0)) * (drawF ? 1 - drawF * 0.12 : 1); this.fov = lerp(this.fov, tf, Math.min(1, dt * 10));
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    // outline of targeted block
    if (this.mode.build && this.canAct) { const r = raycast(this.world, ex, ey, ez, dx, dy, dz, 5); if (r) { this.outline.visible = true; this.outline.position.set(r.x + 0.5, r.y + 0.5, r.z + 0.5); } else this.outline.visible = false; } else this.outline.visible = false;
    this.sun.target.position.set(Math.round(px), Math.round(py), Math.round(pz)); this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, 80);
    if (this.mode.world) {
      const uw = this.world.get(Math.floor(cam.position.x), Math.floor(cam.position.y), Math.floor(cam.position.z)) === B.WATER;
      if (uw !== this.underwater) { this.underwater = uw; this.scene.fog.near = uw ? 1 : 110; this.scene.fog.far = uw ? 28 : 300; this.scene.fog.color.set(uw ? 0x1c4f8f : 0xb5d3fb); if (this.waterOv) this.waterOv.style.display = uw ? 'block' : 'none'; }
    }
    this.parts.update(dt); this.sky.update(dt, cam.position);
    this.renderer.setClearColor(0xb5d3fb); this.renderer.autoClear = true; this.renderer.render(this.scene, cam);
    if (this.camMode === 0 && this.me.hp > 0) { this.renderer.autoClear = false; this.hand.render(this.renderer); }
    // hud
    const cd = $('#cd i'); if (this.mode.cooldown) { cd.style.width = ((this.cdProg ?? 1) * 100) + '%'; cd.style.background = this.cdProg >= 1 ? '#ffffff' : '#aaaaaa'; }
    if (me.speedT > 0) $('#eff').textContent = `Geschwindigkeit II (${Math.ceil(me.speedT / 20)}s)`; else $('#eff').textContent = '';
    this.frames++; this.fpsT += dt; if (this.fpsT >= 0.5) { this.fps = Math.round(this.frames / this.fpsT); this.frames = 0; this.fpsT = 0; if (this.opts.debug) $('#dbg').textContent = `FPS ${this.fps}\nXYZ ${me.x.toFixed(2)} ${me.y.toFixed(2)} ${me.z.toFixed(2)}\nKarte ${this.info.map}`; }
  }
  updateOpp(dt) {
    const o = this.opp, k = 1 - Math.exp(-dt * 20);
    o.x = lerp(o.x, o.tx, k); o.y = lerp(o.y, o.ty, k); o.z = lerp(o.z, o.tz, k); o.yaw = lerpAng(o.yaw, o.tyaw, k); o.pitch = lerp(o.pitch, o.tpitch, k);
    const m = this.oppModel; m.root.position.set(o.x, o.y, o.z); m.root.rotation.y = o.yaw;
    if (o.swing >= 0) { o.swing += dt * 4.5; if (o.swing >= 1) o.swing = -1; }
    m.update({ dt, speed: o.speed, sneak: !!o.sn, swing: o.swing, blocking: !!o.bl, pitch: o.pitch, held: !!o.h, eating: false });
    if (o.dead) { o.deadT = Math.min(1, o.deadT + dt * 2.5); m.root.rotation.z = o.deadT * Math.PI / 2; m.root.position.y -= 0.0; }
    this.nametag.position.set(o.x, o.y + 2.35, o.z); this.nametag.visible = o.init && !o.dead;
  }
  updateEnts(dt) {
    const k = 1 - Math.exp(-dt * 25);
    for (const e of this.ents.values()) {
      const p = e.obj.position;
      if (e.k === 'arrow') { const d = e.t.clone().sub(p); if (d.lengthSq() > 1e-5) { const target = p.clone().add(d); e.obj.lookAt(target.x, target.y, target.z); e.obj.rotateY(Math.PI); } }
      p.lerp(e.t, e.k === 'crystal' ? 1 : k);
      if (e.k === 'crystal') { const t = performance.now() / 1000; e.obj.userData.spin[0].rotation.y = t * 2; e.obj.userData.spin[0].rotation.x = 0.6; e.obj.userData.spin[1].rotation.y = -t * 2.5; e.obj.userData.spin[0].position.y = e.obj.userData.spin[1].position.y = Math.sin(t * 2) * 0.1; }
    }
  }
}
function initCanvasLock(canvas) { try { const p = canvas.requestPointerLock({ unadjustedMovement: false }); if (p && p.catch) p.catch(() => {}); } catch { canvas.requestPointerLock(); } }
