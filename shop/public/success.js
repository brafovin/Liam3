const C = window.SHOP || {}; document.querySelectorAll('[data-name]').forEach((e) => (e.textContent = C.name));
const box = document.getElementById('box'), id = new URLSearchParams(location.search).get('session_id');
const show = (h) => (box.innerHTML = h);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function check(n = 0) {
  if (!id) return show('<h1>Keine Bestellung gefunden</h1><p><a class="btn" href="/">Zur Startseite</a></p>');
  try {
    const r = await fetch('/api/order?session_id=' + encodeURIComponent(id)), d = await r.json();
    if (d.paid) return show(`<div class="ok-ico">✓</div><h1 style="font-size:2rem;margin-bottom:10px">Vielen Dank für deinen Kauf!</h1>
      <p>Deine Zahlung wurde bestätigt${d.email ? ` – eine Bestätigung geht an <b>${esc(d.email)}</b>` : ''}.</p>
      <p style="margin:26px 0"><a class="btn btn-xl" href="${esc(d.downloadUrl)}">Jetzt herunterladen</a></p>
      <p class="secure" style="justify-content:center">Dieser Link gehört nur dir. Bitte gib ihn nicht weiter und speichere diese Seite als Lesezeichen.</p>`);
    if (n < 5) return setTimeout(() => check(n + 1), 2000); // Zahlung kann kurz verzögert bestätigt werden
    show('<h1 style="font-size:2rem">Zahlung noch nicht bestätigt</h1><p>Falls du bezahlt hast, lade die Seite in einer Minute neu oder schreib uns.</p><p><a class="btn" href="/#kontakt">Kontakt</a></p>');
  } catch { show('<h1 style="font-size:2rem">Fehler</h1><p>Die Bestellung konnte nicht geprüft werden. Bitte lade die Seite neu.</p>'); }
}
check();
