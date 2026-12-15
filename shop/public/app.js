(() => {
  const C = window.SHOP || {}, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $$('[data-name]').forEach((e) => (e.textContent = C.name)); $$('[data-price]').forEach((e) => (e.textContent = C.priceLabel));
  document.title = `${C.name} – 1v1 PvP Game für ${C.priceLabel}`; $('#tagline').textContent = C.tagline; $('#year').textContent = new Date().getFullYear();
  if (C.heroImage) { const h = $('#heroBg'); h.style.backgroundImage = `url("${C.heroImage}")`; h.classList.add('img'); }

  // nav
  const nav = $('#nav'), burger = $('#burger'), menu = $('#menu');
  const onScroll = () => nav.classList.toggle('solid', scrollY > 30); addEventListener('scroll', onScroll, { passive: true }); onScroll();
  burger.onclick = () => { const o = menu.classList.toggle('open'); burger.setAttribute('aria-expanded', o); };
  $$('a', menu).forEach((a) => a.addEventListener('click', () => { menu.classList.remove('open'); burger.setAttribute('aria-expanded', false); }));

  // reveal on scroll
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 }) : null;
  $$('.reveal').forEach((e) => (io ? io.observe(e) : e.classList.add('in')));

  // video
  const v = $('#video'), play = '<span class="play"><svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg></span>';
  if (C.videoFile) v.innerHTML = `<video src="${C.videoFile}" controls preload="metadata" playsinline></video>`;
  else if (C.youtubeId && /^[\w-]{6,20}$/.test(C.youtubeId)) {
    v.innerHTML = `<button class="vph" type="button" aria-label="Trailer abspielen" style="background:#000 url('https://i.ytimg.com/vi/${C.youtubeId}/hqdefault.jpg') center/cover">${play}</button>`;
    $('.vph', v).onclick = () => { v.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${C.youtubeId}?autoplay=1&rel=0" title="Trailer" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`; };
  } else v.innerHTML = `<div class="vph" role="img" aria-label="Video-Platzhalter"><div>${play}<b>Trailer-Platzhalter</b><br><small>YouTube-ID oder Videodatei in config.js eintragen</small></div></div>`;

  // gallery + lightbox
  const g = $('#gallery'), grads = ['#2b1d6e,#0b3a55', '#3d1357,#7c2a4f', '#0a3a4a,#1b2f7a', '#4b1d3f,#173a68'];
  const shots = C.screenshots && C.screenshots.length ? C.screenshots : [0, 1, 2, 3];
  shots.forEach((s, i) => {
    const b = document.createElement('button'); b.className = 'shot'; b.type = 'button'; b.setAttribute('aria-label', `Screenshot ${i + 1} vergrößern`);
    if (typeof s === 'string') b.innerHTML = `<img loading="lazy" decoding="async" alt="Screenshot ${i + 1}" src="${s}">`;
    else b.innerHTML = `<div class="ph" style="background:linear-gradient(135deg,${grads[i % 4]})">Screenshot ${i + 1}</div>`;
    g.append(b);
  });
  const lb = document.createElement('div'); lb.className = 'lightbox'; lb.setAttribute('role', 'dialog'); document.body.append(lb);
  g.addEventListener('click', (e) => { const b = e.target.closest('.shot'); if (!b) return; lb.innerHTML = ''; const el = b.firstElementChild.cloneNode(true); el.removeAttribute('loading'); lb.append(el); lb.classList.add('on'); });
  lb.onclick = () => lb.classList.remove('on'); addEventListener('keydown', (e) => e.key === 'Escape' && lb.classList.remove('on'));

  // reviews
  const R = C.reviews || [], esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const star = (n) => '★'.repeat(n) + `<span class="off">${'★'.repeat(5 - n)}</span>`;
  $('#reviews').innerHTML = R.map((r, i) => `<article class="card reveal d${i % 3}"><div class="stars" aria-label="${r.stars} von 5 Sternen">${star(r.stars)}</div><p>${esc(r.text)}</p><div class="who"><span class="av">${esc(r.name[0] || '?')}</span>${esc(r.name)}${C.placeholderReviews ? '<span class="badge">Platzhalter</span>' : ''}</div></article>`).join('');
  if (R.length && !C.placeholderReviews) { const a = R.reduce((s, r) => s + r.stars, 0) / R.length; $('#avg').innerHTML = `<b>${a.toFixed(1).replace('.', ',')}</b><div><div class="stars" style="margin:0">${star(Math.round(a))}</div>aus ${R.length} Bewertungen</div>`; }
  else if (C.placeholderReviews) $('#avg').innerHTML = '<span class="badge" style="margin:0">Platzhalter-Bewertungen – bitte durch echte Kundenmeinungen ersetzen</span>';
  $$('#reviews .reveal').forEach((e) => (io ? io.observe(e) : e.classList.add('in')));

  // buy
  const btn = $('#buyBtn'), err = $('#buyErr'), chk = $('#consent');
  const busy = (b, on) => { b.disabled = on; b.classList.toggle('loading', on); };
  btn.onclick = async () => {
    err.hidden = true;
    if (!chk.checked) { err.textContent = 'Bitte bestätige zuerst die Hinweise zum Widerrufsrecht.'; err.hidden = false; chk.closest('.check').classList.remove('shake'); void chk.offsetWidth; chk.closest('.check').classList.add('shake'); return; }
    busy(btn, true);
    try {
      const r = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent: true }) });
      const d = await r.json();
      if (!r.ok || !d.url) throw new Error(d.error || 'Fehler');
      location.href = d.url;
    } catch (e) { err.textContent = e.message || 'Die Zahlung konnte nicht gestartet werden.'; err.hidden = false; busy(btn, false); }
  };
  addEventListener('pageshow', (e) => e.persisted && busy(btn, false));

  // contact
  const f = $('#contactForm'), msg = $('#formMsg');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const b = $('button', f); msg.hidden = true;
    if (!f.checkValidity()) { f.reportValidity(); return; }
    const data = Object.fromEntries(new FormData(f)); busy(b, true);
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }), d = await r.json();
      if (r.ok) { msg.className = 'note ok'; msg.textContent = 'Danke! Deine Nachricht wurde gesendet.'; f.reset(); }
      else if (d.fallback) { location.href = `mailto:${C.contactMail}?subject=${encodeURIComponent('Anfrage ' + C.name)}&body=${encodeURIComponent(data.message + '\n\n' + data.name)}`; msg.className = 'note'; msg.textContent = 'Dein E-Mail-Programm wurde geöffnet.'; }
      else throw new Error(d.error);
    } catch (x) { msg.className = 'note bad'; msg.textContent = x.message || 'Senden fehlgeschlagen.'; }
    msg.hidden = false; busy(b, false);
  });

  // particles
  const cv = $('#fx'), ctx = cv.getContext('2d'); let W, H, P = [], raf, vis = true;
  const size = () => { const d = Math.min(devicePixelRatio || 1, 2); W = cv.width = cv.offsetWidth * d; H = cv.height = cv.offsetHeight * d; P = Array.from({ length: Math.round(Math.min(70, W / 28)) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: (Math.random() * 2 + .6) * d, s: (Math.random() * .4 + .1) * d, c: Math.random() < .5 ? '124,92,255' : '0,224,255' })); };
  const draw = () => { ctx.clearRect(0, 0, W, H); for (const p of P) { p.y -= p.s; if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; } ctx.fillStyle = `rgba(${p.c},.7)`; ctx.shadowColor = `rgba(${p.c},1)`; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); } raf = vis && requestAnimationFrame(draw); };
  if (!reduce) { size(); addEventListener('resize', size); draw(); new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis) { cancelAnimationFrame(raf); draw(); } }).observe($('.hero')); }
})();
