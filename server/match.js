import { MODES, applyArmor, eloDelta, BOXING_HITS } from '../shared/modes.js';
import { ITEMS } from '../shared/items.js';
import { buildMap } from '../shared/maps.js';
import { B, isSolid } from '../shared/blocks.js';
import { tickPlayer, newPhys, playerBox, distToBox, EYE, overlapsSolid } from '../shared/physics.js';
import * as db from './db.js';

const BOT_LEVELS = {
  easy: { turn: 0.2, cd: [12, 22], miss: 0.45, name: 'Bot (leicht)', elo: 800 },
  normal: { turn: 0.35, cd: [8, 14], miss: 0.3, name: 'Bot (normal)', elo: 1000 },
  hard: { turn: 0.7, cd: [5, 9], miss: 0.12, name: 'Bot (schwer)', elo: 1300 },
};
const rnd = Math.random;
export const AWAY_MS = (typeof process !== 'undefined' && process.env && +process.env.AWAY_MS) || 20000; // how long a dropped player may come back before forfeiting
let matchSeq = 1;

export class Match {
  // players: [{conn, user}|{bot:level}]
  constructor(hub, { mode, map, players, ranked = false }) {
    this.hub = hub; this.id = matchSeq++;
    this.mode = MODES[mode]; this.mapId = map; this.ranked = ranked; this.seed = (Math.random() * 2147483647) | 0;
    this.practice = players.some((p) => p.bot);
    this.tick = 0; this.state = 'init'; this.timer = 0; this.round = 0; this.scores = [0, 0];
    this.ents = new Map(); this.entSeq = 1; this.over = false;
    this.parts = players.map((p, i) => {
      const lvl = p.bot ? BOT_LEVELS[p.bot] || BOT_LEVELS.normal : null;
      const mp = Object.assign(newPhys(), {
        idx: i, conn: p.conn || null, user: p.user || null, bot: !!p.bot, lvl,
        name: p.bot ? lvl.name : p.user.name, elo: p.bot ? lvl.elo : p.user.elo[mode], skin: p.user ? p.user.skin : null, color: p.user ? p.user.color : 3,
        hp: 20, abs: 0, regenT: 0, speedT: 0, inv: 0, alive: true, pitch: 0, sneak: false, slot: 0, held: null, blocking: false,
        lastAtk: -100, hits: 0, totems: 0, tpLock: 0, airMaxY: 0, wasOg: true, lastEat: -100, strafe: 1, strafeT: 0, atkCd: 10, pots: 0, gapples: 0, eatT: 0, potCd: 0, prevY: 0,
      });
      return mp;
    });
    for (const mp of this.parts) if (mp.conn) { mp.conn.match = this; mp.conn.mp = mp; mp.conn.state = 'match'; }
    this.loop = setInterval(() => this.step(), 50);
    this.startRound(true);
  }
  other(mp) { return this.parts[1 - mp.idx]; }
  send(mp, obj) { if (mp.conn) mp.conn.send(obj); }
  all(obj) { for (const mp of this.parts) this.send(mp, obj); }

  // ---------- rounds ----------
  startRound(first = false) {
    this.round++;
    const m = buildMap(this.mapId, this.seed);
    this.world = m.world; this.spawns = m.spawns; this.voidY = m.voidY;
    this.ents.clear();
    const spawnOrder = this.round % 2 ? [0, 1] : [1, 0];
    this.parts.forEach((mp, i) => {
      const s = this.spawns[spawnOrder[i]];
      Object.assign(mp, { x: s[0], y: s[1], z: s[2], yaw: s[3], pitch: 0, vx: 0, vy: 0, vz: 0, og: true, wasOg: true, sprint: false, hp: 20, abs: 0, regenT: 0, speedT: 0, speed: 0, inv: 0, alive: true, blocking: false, airMaxY: s[1], tpLock: 0, prevY: s[1], eatT: 0, potCd: 0 });
      mp.kit = this.mode.kit();
      mp.totems = 0; mp.pots = 0; mp.gapples = 0;
      for (const sl of mp.kit) if (sl) { if (sl.id === 'totem') mp.totems += sl.n; if (sl.id === 'pot_health') mp.pots += sl.n; if (sl.id === 'gapple') mp.gapples += sl.n; }
    });
    this.state = 'countdown'; this.timer = 70;
    this.parts.forEach((mp) => {
      const o = this.other(mp);
      if (first) this.send(mp, {
        t: 'match', id: this.id, mode: this.mode.id, map: this.mapId, seed: this.seed, you: mp.idx, practice: this.practice, ranked: this.ranked,
        opp: { name: o.name, elo: o.elo, skin: o.skin, color: o.color, bot: o.bot }, me: { name: mp.name, elo: mp.elo },
      });
      this.send(mp, { t: 'round', n: this.round, scores: this.scores, spawn: [mp.x, mp.y, mp.z, mp.yaw], kit: mp.kit, armor: this.mode.armor, sharp: this.mode.sharp, countdown: 3, first, hits: this.mode.boxing ? this.parts.map((p) => p.hits) : null });
    });
  }

  // ---------- main loop ----------
  step() {
    if (this.over) return;
    // a player whose connection dropped gets AWAY_MS to return; the match is frozen meanwhile
    const absent = this.parts.filter((p) => p.away);
    if (absent.length) {
      for (const p of absent) if (Date.now() - p.awayAt > AWAY_MS) return this.forfeit(p);
      if (!this.paused) { this.paused = true; for (const mp of this.parts) if (!mp.away) this.send(mp, { t: 'opp_away', s: Math.round(AWAY_MS / 1000) }); }
      return;
    }
    this.paused = false;
    this.tick++;
    if (this.state === 'countdown') { if (--this.timer <= 0) { this.state = 'live'; this.all({ t: 'go' }); } }
    else if (this.state === 'between') { if (--this.timer <= 0) this.startRound(); }
    if (this.state === 'live') {
      for (const mp of this.parts) {
        if (mp.bot) this.botThink(mp);
        if (mp.inv > 0) mp.inv--;
        if (mp.tpLock > 0) mp.tpLock--;
        if (mp.regenT > 0) { mp.regenT--; if (mp.regenT % 25 === 0) this.heal(mp, 1); }
        if (mp.speedT > 0) { mp.speedT--; if (mp.speedT === 0) mp.speed = 0; }
        if (this.mode.regen && this.tick % 80 === 0 && mp.hp < 20) this.heal(mp, 1);
        if (this.mode.id === 'sumo' || this.mode.id === 'boxing') { /* no hunger / fall */ }
        if (mp.y < this.voidY && mp.alive) this.kill(mp, this.other(mp), 'void');
      }
      this.stepEnts();
    }
    // broadcast opponent state
    for (const mp of this.parts) {
      const o = this.other(mp);
      this.send(mp, { t: 'o', x: r3(o.x), y: r3(o.y), z: r3(o.z), yw: r3(o.yaw), pt: r3(o.pitch), og: o.og ? 1 : 0, sn: o.sneak ? 1 : 0, sp: o.sprint ? 1 : 0, sl: o.slot, h: o.held, bl: o.blocking ? 1 : 0, hp: r1(o.hp), ab: r1(o.abs), vx: r3(o.vx), vz: r3(o.vz) });
      if (this.ents.size || this.sentEnts) this.send(mp, { t: 'e', l: [...this.ents.values()].map((e) => [e.id, e.k, r2(e.x), r2(e.y), r2(e.z)]) });
    }
    this.sentEnts = this.ents.size;
  }

  // ---------- client messages ----------
  onMsg(mp, m) {
    if (this.paused && m.t !== 'quit') return;
    switch (m.t) {
      case 'pos': return this.onPos(mp, m);
      case 'sw': this.send(this.other(mp), { t: 'sw' }); break;
      case 'atk': return this.attack(mp, this.other(mp));
      case 'atkc': return this.hitCrystal(mp, m.id | 0);
      case 'blk': return this.onBlock(mp, m);
      case 'cp': return this.placeCrystal(mp, m);
      case 'throw': return this.throwItem(mp, m);
      case 'shoot': return this.shoot(mp, m);
      case 'eat': return this.eat(mp, m);
      case 'quit': return this.forfeit(mp);
    }
  }
  onPos(mp, m) {
    if (this.state !== 'live' || !mp.alive || mp.tpLock > 0) return;
    const nums = [m.x, m.y, m.z, m.yw, m.pt];
    if (nums.some((v) => typeof v !== 'number' || !isFinite(v))) return;
    if (Math.hypot(m.x - mp.x, m.y - mp.y, m.z - mp.z) > 14) { this.send(mp, { t: 'tp', x: mp.x, y: mp.y, z: mp.z }); return; }
    mp.prevY = mp.y;
    mp.x = m.x; mp.y = m.y; mp.z = m.z; mp.yaw = m.yw; mp.pitch = m.pt;
    mp.sneak = !!m.sn; mp.sprint = !!m.sp; mp.slot = m.sl | 0; mp.held = typeof m.h === 'string' ? m.h.slice(0, 20) : null; mp.blocking = !!m.bl && mp.held && ITEMS[mp.held] && ITEMS[mp.held].t === 'weapon' && mp.held.includes('sword');
    const og = !!m.og;
    if (this.world.get(Math.floor(mp.x), Math.floor(mp.y + 0.3), Math.floor(mp.z)) === B.WATER) mp.airMaxY = mp.y; // water breaks the fall
    if (!og) mp.airMaxY = Math.max(mp.airMaxY, mp.y);
    if (og && !mp.wasOg) {
      const fall = mp.airMaxY - mp.y;
      if (fall > 3 && this.mode.fall) this.damage(mp, Math.floor(fall - 3), { kind: 'fall', ignoreArmor: true, noKb: true });
    }
    if (og) mp.airMaxY = mp.y;
    mp.wasOg = og; mp.og = og;
  }

  // ---------- combat ----------
  attack(att, vic) {
    if (this.state !== 'live' || !att.alive || !vic.alive) return;
    const mode = this.mode;
    const eye = [att.x, att.y + EYE - (att.sneak ? 0.08 : 0), att.z];
    const reach = distToBox(eye[0], eye[1], eye[2], playerBox(vic, 0.1));
    if (reach > 5.0) return; // hard melee reach limit: 5 blocks
    if (vic.inv > (20 - mode.hitDelay)) return; // invulnerability window
    const heldId = att.held, it = ITEMS[heldId];
    let base = 1, spd = 4;
    if (it && it.t === 'weapon') { base = mode.cooldown ? it.d19 : it.d18; spd = it.spd; }
    let strength = 1;
    if (mode.cooldown) {
      strength = Math.min(1, (this.tick - att.lastAtk + 0.5) / (20 / spd));
      base *= 0.2 + strength * strength * 0.8;
    }
    att.lastAtk = this.tick;
    const falling = !att.og && att.y < att.prevY - 0.01;
    let crit = falling && (!mode.cooldown ? true : (strength > 0.9 && !att.sprint));
    let dmg = base;
    if (mode.sharp && it && it.t === 'weapon') dmg += mode.cooldown ? (0.5 * mode.sharp + 0.5) * strength : 1.25 * mode.sharp;
    if (crit) dmg *= 1.5;
    if (vic.blocking && !mode.cooldown) dmg = (dmg + 1) * 0.5;
    const sprintHit = att.sprint && (!mode.cooldown || strength > 0.9);
    let kb = 0.4 * (mode.kbScale || 1);
    const dx = vic.x - att.x, dz = vic.z - att.z, d = Math.hypot(dx, dz) || 1;
    let hx = (dx / d) * kb, hz = (dz / d) * kb;
    if (sprintHit) { hx += -Math.sin(att.yaw) * 0.5 * (mode.kbScale || 1); hz += -Math.cos(att.yaw) * 0.5 * (mode.kbScale || 1); }
    if (mode.cooldown) { hx *= 0.4 + 0.6 * strength; hz *= 0.4 + 0.6 * strength; }
    // sprint reset on attacker
    if (sprintHit) { att.vx *= 0.6; att.vz *= 0.6; att.sprint = false; this.send(att, { t: 'slow' }); }
    this.applyHit(att, vic, dmg, crit, hx, hz, 0.4);
  }
  applyHit(att, vic, dmg, crit, hx, hz, vy, extra = {}) {
    const mode = this.mode;
    if (vic.bot) { vic.vx = vic.vx * 0.5 + hx; vic.vz = vic.vz * 0.5 + hz; vic.vy = Math.min(vy, vic.vy * 0.5 + vy); vic.og = false; }
    else this.send(vic, { t: 'kb', hx, hz, vy });
    vic.inv = 20;
    if (mode.boxing) {
      att.hits++;
      this.all({ t: 'hit', v: vic.idx, dmg: 0, crit, hp: vic.hp, hits: this.parts.map((p) => p.hits) });
      if (att.hits >= BOXING_HITS) this.endMatch(att.idx, 'hits');
      return;
    }
    if (mode.noDamage) { this.all({ t: 'hit', v: vic.idx, dmg: 0, crit, hp: vic.hp }); return; }
    this.damage(vic, dmg, { killer: att, crit, kind: extra.kind || 'melee', noKb: true });
  }
  heal(mp, n) { if (!mp.alive) return; mp.hp = Math.min(20, mp.hp + n); this.send(mp, { t: 'hp', hp: mp.hp, abs: mp.abs }); }
  damage(vic, amount, o = {}) {
    if (this.state !== 'live' || !vic.alive || this.mode.noDamage && o.kind !== 'void') return;
    let d = o.ignoreArmor ? amount : applyArmor(amount, this.mode.armor, o.kind === 'blast' ? 'blast' : 'melee');
    if (vic.abs > 0) { const a = Math.min(vic.abs, d); vic.abs -= a; d -= a; }
    vic.hp = Math.max(0, vic.hp - d);
    this.all({ t: 'hit', v: vic.idx, dmg: r1(amount - 0), taken: r1(d), crit: !!o.crit, hp: r1(vic.hp), kind: o.kind });
    this.send(vic, { t: 'hp', hp: vic.hp, abs: vic.abs });
    if (vic.hp <= 0) {
      if (vic.totems > 0) {
        vic.totems--; vic.hp = 2; vic.abs = 8; vic.regenT = 900; vic.inv = 0;
        this.all({ t: 'totem', v: vic.idx }); this.send(vic, { t: 'hp', hp: vic.hp, abs: vic.abs });
        return;
      }
      this.kill(vic, o.killer || this.other(vic), o.kind);
    }
  }
  kill(vic, killer, kind) {
    if (this.state !== 'live' || !vic.alive) return;
    vic.alive = false; vic.hp = 0;
    if (this.ranked) { if (vic.user) db.addKD(vic.user, this.mode.id, false); if (killer && killer.user) db.addKD(killer.user, this.mode.id, true); }
    this.all({ t: 'dead', v: vic.idx, by: killer ? killer.name : null, kind });
    this.endRound(killer ? killer.idx : 1 - vic.idx, kind);
  }
  endRound(winner, reason) {
    this.scores[winner]++;
    this.all({ t: 're', w: winner, scores: this.scores, reason });
    if (this.scores[winner] >= this.mode.rounds) { this.state = 'ending'; setTimeout(() => this.endMatch(winner, reason), 1800); }
    else { this.state = 'between'; this.timer = 70; }
  }
  forfeit(mp) { if (this.over) return; this.endMatch(1 - mp.idx, 'forfeit'); }
  endMatch(winner, reason) {
    if (this.over) return;
    this.over = true; clearInterval(this.loop);
    const res = this.parts.map(() => ({ delta: 0 }));
    const [a, b] = this.parts;
    if (this.ranked && a.user && b.user) {
      const ea = a.user.elo[this.mode.id], eb = b.user.elo[this.mode.id];
      const da = eloDelta(ea, eb, winner === 0 ? 1 : 0), db_ = eloDelta(eb, ea, winner === 1 ? 1 : 0);
      db.recordResult(a.user, this.mode.id, winner === 0, da, b.user.name);
      db.recordResult(b.user, this.mode.id, winner === 1, db_, a.user.name);
      res[0].delta = da; res[1].delta = db_;
    }
    this.parts.forEach((mp, i) => {
      this.send(mp, { t: 'end', winner, you: i, won: winner === i, reason, scores: this.scores, delta: res[i].delta, elo: mp.user ? mp.user.elo[this.mode.id] : null, ranked: this.ranked, hits: this.parts.map((p) => p.hits) });
      if (mp.conn) { mp.conn.match = null; mp.conn.mp = null; mp.conn.state = 'lobby'; }
    });
    this.hub.matchEnded(this);
  }
  detach(conn) { // connection dropped: keep the seat, freeze the match, allow a reconnect
    const mp = conn.mp; if (!mp || this.over) return false;
    mp.conn = null; mp.away = true; mp.awayAt = Date.now(); conn.match = null; conn.mp = null; return true;
  }
  reattach(conn, mp) {
    if (this.over || !mp.away) return false;
    mp.away = false; mp.conn = conn; conn.match = this; conn.mp = mp; conn.state = 'match';
    this.send(mp, { t: 'resumed', hp: mp.hp, abs: mp.abs, round: this.round, scores: this.scores, state: this.state });
    const o = this.other(mp); if (o && !o.away) this.send(o, { t: 'opp_back' });
    return true;
  }
  dispose(conn) { // connection dropped
    const mp = conn.mp; if (mp && !this.over) { mp.conn = null; this.endMatch(1 - mp.idx, 'forfeit'); }
  }

  // ---------- items ----------
  eat(mp, m) {
    if (this.state !== 'live' || !mp.alive || this.tick - mp.lastEat < 24) return;
    mp.lastEat = this.tick;
    mp.abs = Math.min(4, mp.abs + 4); mp.regenT = Math.max(mp.regenT, 100);
    this.send(mp, { t: 'hp', hp: mp.hp, abs: mp.abs });
  }
  throwItem(mp, m) {
    if (this.state !== 'live' || !mp.alive) return;
    const k = m.k; if (!['pot_health', 'pot_speed', 'pearl'].includes(k)) return;
    const [dx, dy, dz] = norm(m.dx, m.dy, m.dz); if (dx === undefined) return;
    const sp = k === 'pearl' ? 1.5 : 0.55;
    const id = this.entSeq++;
    this.ents.set(id, { id, k, o: mp.idx, x: mp.x, y: mp.y + EYE - 0.1, z: mp.z, vx: dx * sp, vy: dy * sp + (k === 'pearl' ? 0 : 0.1), vz: dz * sp, g: k === 'pearl' ? 0.03 : 0.05, age: 0, kind: k });
  }
  shoot(mp, m) {
    if (this.state !== 'live' || !mp.alive) return;
    const p = Math.max(0, Math.min(1, +m.p || 0)); if (p < 0.1) return;
    const [dx, dy, dz] = norm(m.dx, m.dy, m.dz); if (dx === undefined) return;
    const id = this.entSeq++, sp = 3 * p;
    this.ents.set(id, { id, k: 'arrow', o: mp.idx, x: mp.x + dx * 0.5, y: mp.y + EYE - 0.1 + dy * 0.5, z: mp.z + dz * 0.5, vx: dx * sp, vy: dy * sp, vz: dz * sp, g: 0.05, age: 0, power: p });
  }
  stepEnts() {
    for (const e of [...this.ents.values()]) {
      if (e.k === 'crystal') continue;
      e.age++;
      let dead = false;
      for (let s = 0; s < 4 && !dead; s++) {
        e.x += e.vx / 4; e.y += e.vy / 4; e.z += e.vz / 4;
        if (isSolid(this.world.get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)))) { this.impact(e, null, true); dead = true; break; }
        for (const mp of this.parts) {
          if (!mp.alive || (mp.idx === e.o && e.age < 6)) continue;
          const bx = playerBox(mp, e.k === 'arrow' ? 0.1 : 0.05);
          if (e.x > bx[0] && e.x < bx[3] && e.y > bx[1] && e.y < bx[4] && e.z > bx[2] && e.z < bx[5]) { this.impact(e, mp, false); dead = true; break; }
        }
      }
      e.vy -= e.g; if (e.k === 'arrow') { e.vx *= 0.99; e.vy *= 0.99; e.vz *= 0.99; }
      if (e.age > 200 || e.y < this.voidY - 20) dead = true;
      if (dead) this.ents.delete(e.id);
    }
  }
  impact(e, hitP, block) {
    this.ents.delete(e.id);
    const owner = this.parts[e.o];
    if (e.k === 'arrow') {
      if (hitP) {
        const sp = Math.hypot(e.vx, e.vy, e.vz), d = Math.hypot(e.vx, e.vz) || 1;
        if (this.mode.noDamage) return;
        this.applyHit(owner, hitP, 9 * e.power * (0.9 + rnd() * 0.2), e.power > 0.95, (e.vx / d) * 0.25, (e.vz / d) * 0.25, 0.3, { kind: 'arrow' });
        this.send(owner, { t: 'ding' });
      }
      return;
    }
    if (e.k === 'pearl') {
      let x = e.x - e.vx * 0.2, y = e.y - e.vy * 0.2, z = e.z - e.vz * 0.2;
      for (let i = 0; i < 6 && overlapsSolid(this.world, x, y, z); i++) y += 0.5;
      if (!owner.alive) return;
      owner.x = x; owner.y = y; owner.z = z; owner.vx = owner.vy = owner.vz = 0; owner.tpLock = 5; owner.airMaxY = y;
      this.send(owner, { t: 'tp', x, y, z });
      this.damage(owner, 5, { kind: 'fall', ignoreArmor: true, noKb: true });
      return;
    }
    // splash potion
    this.all({ t: 'splash', x: e.x, y: e.y, z: e.z, k: e.k });
    for (const mp of this.parts) {
      if (!mp.alive) continue;
      const dist = hitP === mp ? 0 : Math.hypot(mp.x - e.x, (mp.y + 0.9) - e.y, mp.z - e.z);
      if (dist > 4) continue;
      const f = 1 - dist / 4 * 0.9;
      if (e.k === 'pot_health') this.heal(mp, 6 * f);
      else if (e.k === 'pot_speed') { mp.speed = 2; mp.speedT = Math.round(1350 * f); this.send(mp, { t: 'fx', speed: mp.speedT }); }
    }
  }
  placeCrystal(mp, m) {
    if (this.state !== 'live' || !mp.alive || this.mode.id !== 'crystal') return;
    const x = m.x | 0, y = m.y | 0, z = m.z | 0;
    const id = this.world.get(x, y, z);
    if (id !== B.OBSIDIAN && id !== B.BEDROCK) return;
    if (this.world.get(x, y + 1, z) || this.world.get(x, y + 2, z)) return;
    if (Math.hypot(x + 0.5 - mp.x, y + 1 - (mp.y + EYE), z + 0.5 - mp.z) > 7) return;
    for (const e of this.ents.values()) if (e.k === 'crystal' && e.bx === x && e.by === y && e.bz === z) return;
    const eid = this.entSeq++;
    this.ents.set(eid, { id: eid, k: 'crystal', o: mp.idx, x: x + 0.5, y: y + 1, z: z + 0.5, bx: x, by: y, bz: z, vx: 0, vy: 0, vz: 0, g: 0, age: 0 });
  }
  hitCrystal(mp, id) {
    const e = this.ents.get(id);
    if (!e || e.k !== 'crystal' || this.state !== 'live' || !mp.alive) return;
    if (Math.hypot(e.x - mp.x, e.y + 1 - (mp.y + EYE), e.z - mp.z) > 5.5) return;
    this.ents.delete(id);
    this.all({ t: 'boom', x: e.x, y: e.y + 1, z: e.z });
    for (const p of [mp, this.other(mp)]) {
      if (!p.alive) continue;
      const dx = p.x - e.x, dy = p.y + 0.9 - (e.y + 1), dz = p.z - e.z, dist = Math.hypot(dx, dy, dz);
      if (dist >= 12) continue;
      const impact = 1 - dist / 12;
      const dmg = Math.floor((impact * impact + impact) / 2 * 7 * 12 + 1);
      const d = dist || 1, kb = impact * 1.2;
      if (p.bot) { p.vx += dx / d * kb; p.vy += dy / d * kb; p.vz += dz / d * kb; } else this.send(p, { t: 'kbadd', x: dx / d * kb, y: Math.max(0.25, dy / d * kb), z: dz / d * kb });
      this.damage(p, dmg, { killer: mp, kind: 'blast', noKb: true });
    }
  }
  onBlock(mp, m) {
    if (!this.mode.build || this.state !== 'live' || !mp.alive) return;
    const x = m.x | 0, y = m.y | 0, z = m.z | 0, id = m.id | 0;
    const w = this.world;
    const ok = (() => {
      if (!w.inb(x, y, z) || y >= w.sy - 2) return false;
      if (Math.hypot(x + 0.5 - mp.x, y + 0.5 - (mp.y + EYE), z + 0.5 - mp.z) > 7.5) return false;
      const cur = w.get(x, y, z);
      if (id === 0) return cur !== 0 && cur !== B.BEDROCK && cur !== B.WATER;
      if (id < 1 || id >= B.WATER || (cur !== 0 && cur !== B.WATER)) return false;
      for (const p of this.parts) { const b = playerBox(p, 0); if (x + 1 > b[0] && x < b[3] && y + 1 > b[1] && y < b[4] && z + 1 > b[2] && z < b[5]) return false; }
      return true;
    })();
    if (ok) w.set(x, y, z, id);
    const msg = { t: 'blk', x, y, z, id: w.get(x, y, z) };
    if (ok) this.all(msg); else this.send(mp, msg);
  }

  // ---------- bot ----------
  botThink(b) {
    const o = this.other(b), L = b.lvl;
    if (!b.alive) return;
    const dx = o.x - b.x, dz = o.z - b.z, dist = Math.hypot(dx, dz);
    const want = Math.atan2(-dx, -dz);
    let dyaw = want - b.yaw; while (dyaw > Math.PI) dyaw -= 2 * Math.PI; while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
    b.yaw += Math.max(-L.turn, Math.min(L.turn, dyaw));
    b.pitch = Math.max(-1, Math.min(1, -Math.atan2((o.y + 1.2) - (b.y + EYE), dist)));
    if (--b.strafeT <= 0) { b.strafe = rnd() < 0.5 ? -1 : 1; b.strafeT = 12 + Math.floor(rnd() * 30); }
    const inp = { f: dist > 2.2 ? 1 : 0, s: dist < 5 ? b.strafe * 0.7 : 0, jump: false, sneak: false };
    b.sprint = inp.f > 0 && dist > 2.4;
    // avoid running off ledges
    const lx = b.x + b.vx * 6, lz = b.z + b.vz * 6;
    let ground = false; for (let y = Math.floor(b.y); y >= Math.floor(b.y) - 3; y--) if (this.world.get(Math.floor(lx), y, Math.floor(lz))) { ground = true; break; }
    if (!ground && b.og) { inp.f = 0; inp.s = 0; b.sprint = false; b.vx *= 0.5; b.vz *= 0.5; }
    if ((b.hitX || b.hitZ) && b.og) inp.jump = true;
    if (b.inWater) inp.jump = true;
    if (dist < 3.6 && b.og && rnd() < 0.05 && !this.mode.noDamage) inp.jump = true;
    if (b.eatT > 0) { inp.f *= 0.3; inp.s *= 0.3; b.sprint = false; if (--b.eatT === 0) { this.eat(b, {}); b.gapples--; b.hp = Math.min(20, b.hp + 0); } }
    else if (this.mode.id !== 'nodebuff' && b.hp <= 8 && b.gapples > 0 && !this.mode.noDamage && rnd() < 0.05) b.eatT = 32;
    if (this.mode.id === 'nodebuff' && b.hp <= 11 && b.pots > 0 && b.potCd <= 0) { b.pots--; b.potCd = 14; this.heal(b, 5 + rnd()); }
    if (b.potCd > 0) b.potCd--;
    b.held = this.mode.id === 'axe' ? 'diamond_axe' : (this.mode.boxing || this.mode.id === 'sumo') ? null : 'diamond_sword';
    b.prevY = b.y;
    tickPlayer(this.world, b, inp);
    b.airMaxY = b.og || b.inWater ? b.y : Math.max(b.airMaxY, b.y);
    if (dist < 0.6 && Math.abs(b.y - o.y) < 1.8) { const nx = dist > 0.001 ? -dx / dist : 1, nz = dist > 0.001 ? -dz / dist : 0, k = Math.min(0.15, (0.6 - dist) * 0.5); if (!overlapsSolid(this.world, b.x + nx * k, b.y, b.z + nz * k)) { b.x += nx * k; b.z += nz * k; } }
    if (b.atkCd > 0) b.atkCd--;
    const reach = distToBox(b.x, b.y + EYE, b.z, playerBox(o, 0));
    if (reach < 4.8 && b.atkCd <= 0 && o.alive && this.state === 'live') {
      b.atkCd = L.cd[0] + Math.floor(rnd() * (L.cd[1] - L.cd[0]));
      if (rnd() > L.miss) { this.send(o, { t: 'sw' }); this.attack(b, o); }
    }
    if (this.mode.cooldown && b.atkCd < 6 && rnd() < 0.3) b.atkCd = Math.max(b.atkCd, 6);
  }
}
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
function norm(x, y, z) {
  if (![x, y, z].every((v) => typeof v === 'number' && isFinite(v))) return [];
  const l = Math.hypot(x, y, z); if (l < 0.01) return [];
  return [x / l, y / l, z / l];
}
