// Integration self-test: starts the server on a temp port and plays through matches with fake clients.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import fs from 'node:fs';

const PORT = 3999;
process.on('unhandledRejection', (e) => { console.error(e.message); srv.kill(); process.exit(1); });
const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT, AWAY_MS: '3000' } , stdio: ['ignore', 'pipe', 'inherit'] });
const fail = (m) => { console.error('FAIL:', m); srv.kill(); process.exit(1); };
setTimeout(() => fail('timeout'), 60000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  const c = { name, ws, log: [], waiters: [] };
  ws.on('message', (d) => { const m = JSON.parse(d); c.log.push(m); c.waiters = c.waiters.filter((w) => !(w.t === m.t && (w.res(m), true))); if (m.t === 'err') console.log(name, 'err', m.msg); });
  c.send = (o) => ws.send(JSON.stringify(o));
  c.wait = (t, ms = 8000) => new Promise((res, rej) => { const f = c.log.find((m) => m.t === t && !m._seen); if (f) { f._seen = true; return res(f); } c.waiters.push({ t, res: (m) => { m._seen = true; res(m); } }); setTimeout(() => rej(new Error('wait ' + t + ' ' + name)), ms); });
  c.open = new Promise((r) => ws.on('open', r));
  return c;
}
await sleep(800);
const tag = Date.now().toString(36).slice(-5);
const A = client('A' + tag), B = client('B' + tag);
await Promise.all([A.open, B.open]);
A.send({ t: 'hello', name: A.name, token: 'x' }); B.send({ t: 'hello', name: B.name, token: 'y' });
await A.wait('welcome'); await B.wait('welcome');
console.log('login ok');

// ---- ranked classic match via matchmaking
A.send({ t: 'queue', mode: 'classic' }); B.send({ t: 'queue', mode: 'classic' });
const [ma, mb] = await Promise.all([A.wait('match'), B.wait('match')]);
if (ma.map === undefined || ma.you === mb.you) fail('match idx');
console.log('matched on', ma.map, 'you', ma.you, mb.you);
const ra = await A.wait('round'), rb = await B.wait('round');
await A.wait('go');
const sp = [ra.spawn, rb.spawn];
const bySlot = { [ma.you]: { c: A, sp: ra.spawn }, [mb.you]: { c: B, sp: rb.spawn } };
// walk players toward each other (idx 0 is the attacker 'x' side)
const [p0, p1] = [bySlot[0], bySlot[1]];
const pos = (p, x, y, z, yw, extra = {}) => p.c.send({ t: 'pos', x, y, z, yw, pt: 0, og: 1, sn: 0, sp: 1, sl: 0, h: 'diamond_sword', bl: 0, ...extra });
const tgt = p1.sp; let cx = p0.sp[0], cz = p0.sp[2];
const dirx = Math.sign(tgt[0] - cx);
while (Math.abs(tgt[0] - dirx * 1.5 - cx) > 0.01) { cx += dirx * Math.min(8, Math.abs(tgt[0] - dirx * 1.5 - cx)); p0.c.send({ t: 'pos', x: cx, y: p0.sp[1], z: cz, yw: 0, pt: 0, og: 1, sn: 0, sp: 1, sl: 0, h: 'diamond_sword', bl: 0 }); await sleep(60); }
p1.c.send({ t: 'pos', x: tgt[0], y: tgt[1], z: tgt[2], yw: 0, pt: 0, og: 1, sn: 0, sp: 0, sl: 0, h: 'diamond_sword', bl: 0 });
await sleep(120);
p0.c.send({ t: 'atk' });
const hit = await p0.c.wait('hit'); const kb = await p1.c.wait('kb');
console.log('hit dmg', hit.dmg, 'taken', hit.taken, 'hp', hit.hp, 'kb', kb.hx.toFixed(2), kb.hz.toFixed(2));
if (!(hit.hp < 20) || !(kb.hx !== 0)) fail('damage/kb');
// second hit within invulnerability window must be ignored
p0.c.send({ t: 'atk' }); await sleep(100);
if (p0.c.log.filter((m) => m.t === 'hit').length !== 1) fail('invuln window not applied');
// kill by repeated hits
for (let i = 0; i < 12 && !p0.c.log.find((m) => m.t === 'dead'); i++) { await sleep(560); p0.c.send({ t: 'atk' }); }
const dead = await p0.c.wait('dead'); const re = await p0.c.wait('re');
console.log('dead v', dead.v, 'round winner', re.w, 'scores', re.scores);
if (dead.v !== 1 || re.w !== 0) fail('round result');
// forfeit to finish match + ELO
p1.c.send({ t: 'quit' });
const end = await p0.c.wait('end'); const endB = await p1.c.wait('end');
console.log('end', end.won, end.delta, end.elo, '| loser', endB.won, endB.delta, endB.elo);
if (!(end.delta > 0 && endB.delta < 0)) fail('elo');

// ---- profile + leaderboard
A.send({ t: 'lb', mode: 'classic' }); const lb = await A.wait('lb');
console.log('leaderboard', lb.rows.map((r) => r.name + ':' + r.elo).join(', '));
if (lb.rows.length < 2) fail('leaderboard');
A.send({ t: 'prof', name: A.name }); const pf = await A.wait('prof'); console.log('profile wins', pf.p.totals.w, 'streak', pf.p.streak);

// ---- private room + crystal pvp with block/crystal
A.send({ t: 'rcreate', mode: 'crystal' }); const room = await A.wait('room');
B.send({ t: 'rjoin', code: room.code }); await B.wait('room');
A.send({ t: 'rstart' });
const [cm1, cm2] = await Promise.all([A.wait('match'), B.wait('match')]);
await Promise.all([A.wait('go'), B.wait('go')]);
const cr = await A.wait('round');
const me = cm1.you === 0 ? A : B; const mySpawn = (cm1.you === 0 ? await A.log.filter((m) => m.t === 'round').pop() : await B.log.filter((m) => m.t === 'round').pop()).spawn;
me.send({ t: 'pos', x: mySpawn[0], y: mySpawn[1], z: mySpawn[2], yw: 0, pt: 0, og: 1, sn: 0, sp: 0, sl: 0, h: 'obsidian', bl: 0 });
await sleep(100);
me.send({ t: 'blk', x: Math.floor(mySpawn[0]) + 1, y: Math.floor(mySpawn[1]), z: Math.floor(mySpawn[2]), id: 9 });
const blk = await me.wait('blk'); console.log('block placed', blk.id);
if (blk.id !== 9) fail('block');
me.send({ t: 'cp', x: Math.floor(mySpawn[0]) + 1, y: Math.floor(mySpawn[1]), z: Math.floor(mySpawn[2]) });
await sleep(150);
const ents = me.log.filter((m) => m.t === 'e').pop();
console.log('entities', JSON.stringify(ents && ents.l));
if (!ents || !ents.l.length) fail('crystal entity');
me.send({ t: 'atkc', id: ents.l[0][0] });
const boom = await me.wait('boom'); const hp = await me.wait('hit'); console.log('boom at', boom.x, 'dmg', hp.dmg, 'taken', hp.taken, 'hp', hp.hp);
me.send({ t: 'quit' }); await me.wait('end');

// ---- practice bot
A.send({ t: 'bot', mode: 'nodebuff', level: 'hard' }); const bm = await A.wait('match'); console.log('bot match', bm.opp.name, bm.map);
await A.wait('go');
await sleep(4500);
const opp = A.log.filter((m) => m.t === 'o').pop();
console.log('bot pos', opp.x, opp.y, opp.z, 'my hits taken', A.log.filter((m) => m.t === 'hit').length);
A.send({ t: 'quit' }); await A.wait('end');
// ---- world mode: random seed, deterministic generation, bot walks on terrain
{
  A.send({ t: 'bot', mode: 'world', level: 'normal' }); const wm = await A.wait('match'); console.log('world match', wm.map, 'seed', wm.seed);
  if (wm.map !== 'world_random' || typeof wm.seed !== 'number') fail('world match info');
  const { buildMap } = await import('../shared/maps.js');
  const m1 = buildMap(wm.map, wm.seed), m2 = buildMap(wm.map, wm.seed), m3 = buildMap(wm.map, wm.seed + 1);
  if (Buffer.compare(Buffer.from(m1.world.data), Buffer.from(m2.world.data)) !== 0) fail('world not deterministic');
  if (Buffer.compare(Buffer.from(m1.world.data), Buffer.from(m3.world.data)) === 0) fail('different seeds give same world');
  await A.wait('go'); const o0 = A.log.filter((m) => m.t === 'o').pop() || { x: 0, z: 0 };
  await sleep(4000);
  const o1 = A.log.filter((m) => m.t === 'o').pop();
  console.log('world bot moved', Math.hypot(o1.x - o0.x, o1.z - o0.z).toFixed(1), 'y', o1.y);
  if (!o1 || o1.y < 1 || o1.y > 79) fail('world bot position');
  A.send({ t: 'quit' }); await A.wait('end');
}
// ---- connection system: handshake, ping, takeover, reconnect/resume, grace expiry
{
  const hi = A.log.find((m) => m.t === 'hi'); if (!hi || hi.v !== 2) fail('handshake (hi) missing or wrong protocol');
  A.send({ t: 'ping', ts: Date.now() }); const pong = await A.wait('pong'); if (typeof pong.st !== 'number') fail('pong'); console.log('handshake + ping ok');
  const A2 = client(A.name); await A2.open; A2.send({ t: 'hello', name: A.name, token: 'x' }); await A2.wait('welcome'); await A.wait('kicked'); console.log('account takeover ok (old socket kicked)');
  const BAD = client(A.name); await BAD.open; BAD.send({ t: 'hello', name: A.name, token: 'wrong' }); const be = await BAD.wait('err'); if (!be.fatal) fail('wrong token must be rejected'); console.log('wrong token rejected');
  A2.send({ t: 'bot', mode: 'classic', level: 'easy' }); await A2.wait('match'); await A2.wait('go');
  A2.ws.terminate(); await sleep(700); // connection drops mid-match
  const A3 = client(A.name); await A3.open; A3.send({ t: 'hello', name: A.name, token: 'x' });
  await A3.wait('welcome'); const rs = await A3.wait('resumed'); if (rs.round !== 1) fail('resume round'); console.log('resumed running match, hp', rs.hp);
  const n0 = A3.log.filter((m) => m.t === 'o').length; await sleep(800);
  if (A3.log.filter((m) => m.t === 'o').length <= n0) fail('match did not continue after resume'); console.log('match continues after resume');
  A3.ws.terminate(); await sleep(3800); // grace (AWAY_MS=3000) expires: forfeit
  const A4 = client(A.name); await A4.open; A4.send({ t: 'hello', name: A.name, token: 'x' }); await A4.wait('welcome'); await sleep(600);
  if (A4.log.some((m) => m.t === 'resumed')) fail('must not resume after the grace period'); console.log('grace expiry ok (no resume)');
  A4.send({ t: 'bot', mode: 'sumo', level: 'easy' }); await A4.wait('match'); console.log('lobby usable again after forfeit');
  A4.send({ t: 'quit' }); await A4.wait('end');
}
console.log('ALL OK'); srv.kill(); process.exit(0);
