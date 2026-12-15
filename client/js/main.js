import * as THREE from 'three';
import { MODES, MODE_LIST } from '/shared/modes.js';
import { MAPS } from '/shared/maps.js';
import { NetHub, resolveServer } from './net.js';
const LocalNet = window.__LOCAL__ ? (await import('./local.js')).LocalNet : null;
import { Game } from './game.js';
import { initAudio, setVolume, sfx } from './audio.js';
import { itemIcon, menuBackground, SKINS, paintSkin } from './textures.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const LS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const SS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
document.documentElement.style.setProperty('--dirt', `url(${menuBackground()})`);

const SPLASH = ['1v1 me!', 'Kein Lag, nur Skill!', 'W-Tap!', 'Block-Hit!', 'Crits!', 'Sky-Arenen!', 'ELO grinden!', 'Gapple Time!', 'Pearl & Pot!', 'Knockback!', 'Bridge it!'];
$('#splash').textContent = $('#splash2').textContent = SPLASH[Math.floor(Math.random() * SPLASH.length)];

const opts = Object.assign({ sens: 1, fov: 70, vol: 0.5, debug: false, quality: 'auto' }, LS('bd_opts', {}));
const profile = { name: LS('bd_name', ''), token: LS('bd_token', null) || Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, '0')).join(''), color: LS('bd_color', 0), skin: LS('bd_skin', null) };
SS('bd_token', profile.token);
setVolume(opts.vol);

// The renderer must never stop the menus from working: without WebGL we show a clear message instead of failing silently.
let renderer = null, glError = '', lowQuality = opts.quality === 'low';
for (const aa of lowQuality ? [false] : [true, false]) {
  try { renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: aa, powerPreference: 'high-performance' }); break; } catch (e) { glError = e.message || String(e); }
}
if (renderer) {
  try { // software renderers (no real GPU) get the light settings automatically
    const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'), name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    if (opts.quality !== 'high' && /swiftshader|llvmpipe|software|basic render/i.test(name)) lowQuality = true;
  } catch { /* ignore */ }
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !lowQuality; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(lowQuality ? 1 : Math.min(devicePixelRatio, 2));
}
const net = new NetHub(LocalNet);
const app = { renderer, net, opts, profile, leaveMatch, lowQuality };
let game = null, lobby = { players: [], q: {} }, me = null, selMode = 'classic', lbMode = 'all', room = null, queueing = false;

// ---------------------------------------------------------------- helpers
function toast(t, ms = 2500) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => (e.style.display = 'none'), ms); }
function show(id) { $$('.screen').forEach((s) => s.classList.toggle('hidden', s.id !== id)); sfx.click(); if (id === 's-modes') renderModes(); if (id === 's-lb') loadLb(lbMode); if (id === 's-room') renderRoom(); }
$$('[data-go]').forEach((b) => (b.onclick = () => { initAudio(); show(b.dataset.go); }));
document.addEventListener('click', (e) => { if (e.target.closest('.mcbtn')) initAudio(); }, true);
function modeIcon(id) { const m = MODES[id]; const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#00000055'; g.fillRect(0, 0, 48, 48); g.drawImage(itemIcon(m.icon), 4, 4, 40, 40); return c; }

// ---------------------------------------------------------------- login
function renderSkins() {
  const box = $('#skin-colors'); box.innerHTML = '';
  SKINS.forEach((s, i) => { const d = document.createElement('i'); d.style.background = `rgb(${s.shirt})`; d.title = s.name; d.className = i === profile.color ? 'sel' : ''; d.onclick = () => { profile.color = i; profile.skin = null; SS('bd_skin', null); SS('bd_color', i); renderSkins(); }; box.appendChild(d); });
  const c = $('#skin-preview'), g = c.getContext('2d'); g.clearRect(0, 0, 64, 64);
  if (profile.skin) { const img = new Image(); img.onload = () => { g.drawImage(img, 0, 0); }; img.src = profile.skin; } else g.drawImage(paintSkin(profile.color), 0, 0);
}
$('#skin-file').onchange = (e) => {
  const f = e.target.files[0]; if (!f) return; if (f.size > 30000) { $('#login-err').textContent = 'Skin-Datei zu groß (max. 30 KB).'; return; }
  const r = new FileReader(); r.onload = () => { const img = new Image(); img.onload = () => { if (img.width !== 64 || (img.height !== 64 && img.height !== 32)) { $('#login-err').textContent = 'Skin muss 64×64 oder 64×32 Pixel groß sein.'; return; } profile.skin = r.result; SS('bd_skin', r.result); $('#login-err').textContent = ''; renderSkins(); }; img.src = r.result; }; r.readAsDataURL(f);
};
$('#in-name').value = profile.name;
renderSkins();
// ---------------------------------------------------------------- connection / login
const server = { url: resolveServer(!!LocalNet) };
let loginGen = 0, loginTimer = null, autoTimer = null, droppedAt = 0;
const setErr = (t, kind = '') => { const e = $('#login-err'); e.textContent = t; e.dataset.kind = kind; };
const busy = (on) => { const b = $('#btn-login'); b.disabled = on; b.textContent = on ? 'Verbinde …' : 'Verbinden'; };
const REASONS = { timeout: 'Der Server antwortet nicht.', refused: 'Server nicht erreichbar.', proto: 'Neue Version verfügbar – bitte Seite neu laden (Strg+F5).' };
async function connectBackend(gen) {
  if (server.url) {
    setErr('Suche Server …', 'info');
    try { await net.useOnline(server.url, 5000); return gen === loginGen; } catch (e) {
      if (gen !== loginGen) return false;
      if (net.hasOffline) { setErr((REASONS[e.message] || 'Verbindung fehlgeschlagen.') + ' Starte Offline-Modus …', 'info'); net.useOffline(); return true; }
      setErr((REASONS[e.message] || 'Verbindung fehlgeschlagen.') + ' Bitte erneut versuchen.'); return false;
    }
  }
  if (net.hasOffline) { net.useOffline(); return true; }
  setErr('Kein Server konfiguriert.'); return false;
}
async function login() {
  initAudio(); clearTimeout(autoTimer); $('#btn-autocancel').classList.add('hidden');
  const name = $('#in-name').value.trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { setErr('Name: 3–16 Zeichen (A–Z, 0–9, _).'); return; }
  profile.name = name; SS('bd_name', name);
  const gen = ++loginGen; busy(true);
  if (!(await connectBackend(gen))) { if (gen === loginGen) busy(false); return; }
  setErr('Melde an …', 'info');
  net.login({ name, token: profile.token, skin: profile.skin, color: profile.color });
  clearTimeout(loginTimer);
  loginTimer = setTimeout(() => { if (gen === loginGen && $('#btn-login').disabled) { setErr('Keine Antwort vom Server. Bitte erneut versuchen.'); busy(false); } }, 8000);
}
$('#btn-login').onclick = login;
$('#in-name').onkeydown = (e) => { if (e.key === 'Enter') login(); };
$('#btn-offline').style.display = LocalNet ? '' : 'none';
$('#btn-offline').onclick = () => { // play offline right away (also cancels a pending connection attempt)
  const name = $('#in-name').value.trim(); if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { setErr('Zuerst einen Namen eingeben (3–16 Zeichen).'); return; }
  server.url = null; loginGen++; login();
};
$('#btn-logout').onclick = () => { SS('bd_auto', false); location.reload(); };
$('#opt-server').value = LS('bd_server', '') || '';
$('#btn-server').onclick = () => { SS('bd_server', $('#opt-server').value.trim()); location.reload(); };

// status badge + banners
const ns = $('#netstat'), nb = $('#netbanner');
function banner(text, kind = 'warn', ms = 0) { nb.textContent = text; nb.className = 'show ' + kind; clearTimeout(banner._t); if (ms) banner._t = setTimeout(() => (nb.className = ''), ms); }
const bannerOff = () => { clearTimeout(banner._t); nb.className = ''; };
net.onStatus((s) => {
  let cls = 'ok', txt = '';
  if (s.mode === 'offline') { cls = 'off'; txt = 'Offline-Modus'; }
  else if (s.state === 'open') { cls = !s.ping ? 'mid' : s.ping < 90 ? 'ok' : s.ping < 220 ? 'mid' : 'bad'; txt = `Online · ${s.ping ? s.ping + ' ms' : '…'}`; }
  else if (s.state === 'connecting') { cls = 'mid'; txt = 'Verbinde …'; }
  else if (s.state === 'reconnecting') { cls = 'warn'; txt = `Verbinde neu … (${s.attempt})`; }
  else if (s.state === 'failed' || s.state === 'closed') { cls = 'bad'; txt = 'Getrennt'; }
  else if (s.state === 'kicked') { cls = 'bad'; txt = 'Abgemeldet'; }
  else { ns.style.display = 'none'; return; }
  ns.style.display = 'block'; ns.className = cls; ns.textContent = txt;
  if (s.mode !== 'online' || !me) return;
  if (s.state === 'reconnecting') { if (!droppedAt) droppedAt = Date.now(); banner(`⚠ Verbindung unterbrochen – verbinde neu (Versuch ${s.attempt}) …`, 'warn'); }
  else if (s.state === 'open' && s.restored) { droppedAt = 0; banner('✔ Verbindung wiederhergestellt', 'ok', 2500); }
  else if (s.state === 'failed') { banner(s.reason === 'proto' ? REASONS.proto : '✖ Verbindung verloren. Seite neu laden zum Wiederverbinden.', 'bad'); }
});
setInterval(() => { // a dropped connection can't be saved forever: the server forfeits after its grace period
  if (droppedAt && game && Date.now() - droppedAt > 26000) { droppedAt = 0; toast('Match wegen Verbindungsabbruch beendet.', 4000); leaveMatch(); }
}, 1000);

// ---------------------------------------------------------------- network handlers
net.on('err', (m) => { if (m.fatal) { clearTimeout(loginTimer); setErr(m.msg); busy(false); } else { toast(m.msg); $('#room-err').textContent = m.msg; } });
net.on('kicked', (m) => { clearTimeout(loginTimer); if (game) { game.stop(); game = null; } me = null; bannerOff(); busy(false); setErr(m.msg || 'Abgemeldet.'); show('s-login'); });
net.on('opp_away', (m) => banner(`⏸ Gegner hat die Verbindung verloren – warte bis zu ${m.s} s …`, 'warn'));
net.on('opp_back', () => banner('▶ Gegner ist zurück', 'ok', 2000));
net.on('welcome', (m) => {
  clearTimeout(loginTimer); me = m.profile; setErr(''); busy(false); renderWho(); SS('bd_auto', true);
  if (game && game.running) return; // reconnected during a match: the match continues, no menu
  $('#queue').classList.add('hidden'); queueing = false; room = null; show('s-main');
});
net.on('lobby', (m) => { lobby = m; renderOnline(); if (!$('#s-modes').classList.contains('hidden')) renderModeDetail(); });
net.on('chat', (m) => { const l = $('#chat-log'), d = document.createElement('div'); d.innerHTML = `<b></b> `; d.querySelector('b').textContent = m.from + ':'; d.appendChild(document.createTextNode(' ' + m.text)); l.appendChild(d); l.scrollTop = l.scrollHeight; while (l.children.length > 60) l.firstChild.remove(); });
net.on('queue', (m) => {
  if (m.off) { $('#queue').classList.add('hidden'); queueing = false; return; }
  queueing = true; $('#queue').classList.remove('hidden'); $('#q-mode').textContent = `${MODES[m.mode].name} · Ranglistenspiel`; $('#q-time').textContent = `Wartezeit ${m.waited}s · ${m.size} in der Warteschlange`;
});
net.on('room', (m) => { if (m.closed) { room = null; } else room = m; renderRoom(); if (room && $('#s-room').classList.contains('hidden')) show('s-room'); });
net.on('lb', (m) => renderLb(m));
net.on('prof', (m) => renderProf(m.p));
net.on('match', (m) => {
  $('#queue').classList.add('hidden'); queueing = false; room = null;
  $$('.screen').forEach((s) => s.classList.add('hidden'));
  if (!renderer) { toast('3D-Grafik (WebGL) ist in diesem Browser nicht verfügbar. Aktiviere die Hardwarebeschleunigung oder nutze Chrome/Edge/Firefox.', 7000); show('s-main'); net.send({ t: 'quit' }); return; }
  game = new Game(app); game.start(m); window.__game = game;
});
net.on('*', (m) => { if (game && game.running && m.t !== 'match') game.handle(m); });

function leaveMatch() {
  if (game) { game.stop(); game = null; }
  show('s-main'); net.send({ t: 'prof', name: profile.name });
}

// ---------------------------------------------------------------- main menu
function renderWho() { if (!me) return; $('#who').textContent = `${me.name} · ELO ${me.overall} · ${me.totals.w}S / ${me.totals.l}N`; }
function renderOnline() {
  const box = $('#online'); box.innerHTML = ''; $('#online-n').textContent = `(${lobby.players.length})`;
  for (const p of lobby.players) { const d = document.createElement('div'); d.innerHTML = '<span></span><span class="dim"></span>'; d.children[0].textContent = p.name; d.children[1].textContent = `${p.status} · ${p.elo}`; d.onclick = () => { net.send({ t: 'prof', name: p.name }); show('s-prof'); }; box.appendChild(d); }
}
$('#chat-in').onkeydown = (e) => { if (e.key === 'Enter' && e.target.value.trim()) { net.send({ t: 'chat', text: e.target.value }); e.target.value = ''; } };
$('#btn-prof').onclick = () => { net.send({ t: 'prof', name: profile.name }); show('s-prof'); };
$('#btn-bot-main').onclick = () => { selMode = selMode || 'classic'; show('s-modes'); };

// ---------------------------------------------------------------- modes
function renderModes() {
  const g = $('#mode-grid'); g.innerHTML = '';
  for (const m of MODE_LIST) {
    const d = document.createElement('div'); d.className = 'mode' + (m.id === selMode ? ' sel' : ''); d.appendChild(modeIcon(m.id));
    d.insertAdjacentHTML('beforeend', `<span>${m.name}</span><small>${lobby.q[m.id] || 0} wartend</small>`);
    d.onclick = () => { selMode = m.id; sfx.click(); renderModes(); }; g.appendChild(d);
  }
  renderModeDetail();
}
function renderModeDetail() {
  const m = MODES[selMode], box = $('#mode-detail'); if (!m) return;
  const elo = me ? (me.elo[selMode] ?? 1000) : 1000, st = me ? me.stats[selMode] : { w: 0, l: 0 };
  box.innerHTML = `<h3>${m.name}</h3><div class="dim">${m.desc}</div><div class="dim">Deine ELO: <b style="color:#ffff55">${elo}</b> · Bilanz ${st.w}S/${st.l}N · Karten: ${m.maps.map((id) => MAPS[id].name).join(', ')}</div>
  <div class="acts"><button class="mcbtn green" id="b-rank">Ranglistenspiel suchen</button><button class="mcbtn" id="b-bot">Gegen Bot üben</button><select id="b-lvl" class="mcinput"><option value="easy">Bot: leicht</option><option value="normal" selected>Bot: normal</option><option value="hard">Bot: schwer</option></select><button class="mcbtn" id="b-room">Privater Raum</button></div>`;
  $('#b-rank').onclick = () => net.send({ t: 'queue', mode: selMode });
  $('#b-bot').onclick = () => net.send({ t: 'bot', mode: selMode, level: $('#b-lvl').value });
  $('#b-room').onclick = () => { net.send({ t: 'rcreate', mode: selMode }); };
}
$('#btn-qcancel').onclick = () => net.send({ t: 'unq' });

// ---------------------------------------------------------------- rooms
for (const sel of [$('#room-new-mode'), $('#room-mode')]) for (const m of MODE_LIST) sel.add(new Option(m.name, m.id));
$('#room-new-mode').value = 'classic';
$('#btn-rcreate').onclick = () => net.send({ t: 'rcreate', mode: $('#room-new-mode').value });
$('#btn-rjoin').onclick = () => net.send({ t: 'rjoin', code: $('#room-join-in').value.trim() });
$('#room-join-in').onkeydown = (e) => { if (e.key === 'Enter') $('#btn-rjoin').click(); };
$('#btn-rleave').onclick = () => net.send({ t: 'rleave' });
$('#btn-rstart').onclick = () => net.send({ t: 'rstart' });
$('#btn-room-back').onclick = () => { if (room) net.send({ t: 'rleave' }); show('s-main'); };
$('#room-mode').onchange = () => net.send({ t: 'rset', mode: $('#room-mode').value });
$('#room-map').onchange = () => net.send({ t: 'rset', mode: $('#room-mode').value, map: $('#room-map').value });
function renderRoom() {
  $('#room-none').classList.toggle('hidden', !!room); $('#room-in').classList.toggle('hidden', !room); if (!room) return;
  $('#room-code').textContent = room.code; const host = room.host === profile.name;
  $('#room-players').innerHTML = `<div>👑 ${room.host}</div><div>${room.guest ? room.guest : '<span class="dim">Warte auf Gegner...</span>'}</div>`;
  $('#room-mode').value = room.mode; const ms = $('#room-map'); ms.innerHTML = ''; for (const id of MODES[room.mode].maps) ms.add(new Option(MAPS[id].name, id)); ms.value = room.map;
  $('#room-host-ctl').style.display = host ? 'flex' : 'none'; $('#room-host-ctl').style.gap = '8px'; $('#btn-rstart').style.display = host ? 'inline-block' : 'none'; $('#btn-rstart').disabled = !room.guest;
  $('#room-info').textContent = `${MODES[room.mode].name} auf ${MAPS[room.map].name} · ungewertet`;
}

// ---------------------------------------------------------------- leaderboard + profile
function loadLb(mode) { lbMode = mode; const t = $('#lb-tabs'); t.innerHTML = ''; for (const id of ['all', ...MODE_LIST.map((m) => m.id)]) { const b = document.createElement('button'); b.className = 'mcbtn' + (id === mode ? ' on' : ''); b.textContent = id === 'all' ? 'Gesamt' : MODES[id].name; b.onclick = () => loadLb(id); t.appendChild(b); } net.send({ t: 'lb', mode }); }
function renderLb(m) {
  const t = $('#lb-table'); t.innerHTML = '<tr><th>#</th><th>Spieler</th><th>ELO</th><th>Siege</th><th>Niederlagen</th></tr>';
  m.rows.forEach((r, i) => { const tr = document.createElement('tr'); if (r.name === profile.name) tr.className = 'me'; tr.innerHTML = `<td class="n">${i + 1}</td><td></td><td>${r.elo}</td><td>${r.w}</td><td>${r.l}</td>`; tr.children[1].textContent = r.name; t.appendChild(tr); });
  if (!m.rows.length) t.insertAdjacentHTML('beforeend', '<tr><td colspan="5" class="dim">Noch keine Ergebnisse – spiel ein Ranglistenspiel!</td></tr>');
}
function renderProf(p) {
  if (p.name === profile.name) { me = p; renderWho(); }
  const rows = MODE_LIST.map((m) => `<tr><td>${m.name}</td><td>${p.elo[m.id]}</td><td>${p.stats[m.id].w}</td><td>${p.stats[m.id].l}</td><td>${p.stats[m.id].k}/${p.stats[m.id].d}</td></tr>`).join('');
  const hist = p.history.map((h) => `<tr><td>${MODES[h.mode].name}</td><td></td><td style="color:${h.won ? '#55ff55' : '#ff5555'}">${h.won ? 'Sieg' : 'Niederlage'}</td><td>${h.delta >= 0 ? '+' : ''}${h.delta}</td><td>${new Date(h.t).toLocaleDateString()}</td></tr>`).join('');
  const body = $('#prof-body'); const wr = p.totals.matches ? Math.round(p.totals.w / p.totals.matches * 100) : 0;
  body.innerHTML = `<h2></h2><div class="stats"><div class="stat"><b>${p.overall}</b>ELO</div><div class="stat"><b>${p.totals.w}</b>Siege</div><div class="stat"><b>${p.totals.l}</b>Niederlagen</div><div class="stat"><b>${wr}%</b>Siegquote</div><div class="stat"><b>${p.streak}</b>Serie</div><div class="stat"><b>${p.best}</b>Beste Serie</div><div class="stat"><b>${p.totals.k}</b>Kills</div><div class="stat"><b>${p.totals.d}</b>Tode</div></div>
  <table><tr><th>Modus</th><th>ELO</th><th>S</th><th>N</th><th>K/D</th></tr>${rows}</table><h3>Letzte Matches</h3><table>${hist || '<tr><td class="dim">Noch keine Matches.</td></tr>'}</table>`;
  body.querySelector('h2').textContent = p.name;
}

// ---------------------------------------------------------------- options
const bindOpt = (id, key, scale, fmt) => { const el = $('#opt-' + id), v = $('#v-' + id); el.value = opts[key] * scale; v.textContent = fmt(el.value); el.oninput = () => { opts[key] = el.value / scale; v.textContent = fmt(el.value); SS('bd_opts', opts); if (key === 'vol') setVolume(opts.vol); }; };
bindOpt('sens', 'sens', 100, (v) => v + '%'); bindOpt('fov', 'fov', 1, (v) => v + '°'); bindOpt('vol', 'vol', 100, (v) => v + '%');
const q = $('#opt-quality'); if (q) { q.value = opts.quality; q.onchange = () => { opts.quality = q.value; SS('bd_opts', opts); toast('Grafikqualität wird beim nächsten Neuladen übernommen.', 3000); }; }
$('#opt-fps').checked = opts.debug; $('#opt-fps').onchange = (e) => { opts.debug = e.target.checked; SS('bd_opts', opts); };

window.__app = app;

if (!renderer) $('#login-err').textContent = 'Hinweis: WebGL fehlt in diesem Browser. Menüs gehen, Spielen braucht 3D-Grafik (Hardwarebeschleunigung aktivieren).';
window.__ready = true;

// automatic sign-in for returning players (can be cancelled)
if (/^[A-Za-z0-9_]{3,16}$/.test(profile.name) && LS('bd_auto', true) && !new URLSearchParams(location.search).has('noauto')) {
  $('#btn-autocancel').classList.remove('hidden'); setErr(`Automatische Anmeldung als ${profile.name} …`, 'info');
  autoTimer = setTimeout(login, 700);
  $('#btn-autocancel').onclick = () => { clearTimeout(autoTimer); $('#btn-autocancel').classList.add('hidden'); setErr(''); };
}
