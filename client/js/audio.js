// Tiny synthesized sound effects (no external assets)
let ctx = null, master = null, vol = 0.5;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = vol; master.connect(ctx.destination); } catch { ctx = null; }
}
export function setVolume(v) { vol = v; if (master) master.gain.value = v; }
function tone(f0, f1, dur, type = 'square', g = 0.2, delay = 0) {
  if (!ctx) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), a = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(a); a.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
let nbuf = null;
function noise(dur, freq = 1200, g = 0.3, type = 'lowpass', delay = 0, q = 1) {
  if (!ctx) return; if (!nbuf) { nbuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain();
  s.buffer = nbuf; f.type = type; f.frequency.value = freq; f.Q.value = q; a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(a); a.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
export const sfx = {
  click() { tone(900, 700, 0.05, 'square', 0.08); },
  hit() { noise(0.12, 900, 0.5); tone(220, 90, 0.1, 'square', 0.18); },
  crit() { noise(0.15, 2500, 0.4, 'highpass'); tone(600, 1200, 0.14, 'triangle', 0.2); },
  hurt() { tone(330, 110, 0.22, 'sawtooth', 0.22); noise(0.1, 700, 0.3); },
  swing() { noise(0.09, 1800, 0.12, 'bandpass'); },
  step() { noise(0.06, 500 + Math.random() * 200, 0.12); },
  land() { noise(0.1, 350, 0.25); },
  jump() { noise(0.05, 600, 0.08); },
  place() { noise(0.09, 700, 0.3); tone(140, 100, 0.06, 'square', 0.1); },
  breakb() { noise(0.2, 900, 0.45); tone(160, 60, 0.12, 'square', 0.12); },
  bow() { tone(180, 90, 0.15, 'triangle', 0.25); noise(0.1, 2500, 0.2, 'bandpass'); },
  eat() { noise(0.07, 1500, 0.3, 'bandpass'); },
  burp() { tone(120, 70, 0.25, 'sawtooth', 0.15); },
  splash() { noise(0.35, 2200, 0.35, 'bandpass'); tone(500, 300, 0.2, 'sine', 0.1); },
  pearl() { tone(700, 200, 0.3, 'sine', 0.2); tone(400, 800, 0.2, 'sine', 0.1, 0.1); },
  boom() { noise(0.9, 400, 0.9); tone(90, 30, 0.7, 'sawtooth', 0.4); },
  ding() { tone(1500, 1500, 0.2, 'sine', 0.2); tone(2000, 2000, 0.25, 'sine', 0.1, 0.05); },
  totem() { for (let i = 0; i < 6; i++) tone(500 + i * 130, 520 + i * 130, 0.18, 'triangle', 0.14, i * 0.07); },
  count() { tone(800, 800, 0.12, 'square', 0.12); },
  go() { tone(1200, 1200, 0.3, 'square', 0.14); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.25, 'square', 0.14, i * 0.12)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, f, 0.3, 'sawtooth', 0.12, i * 0.15)); },
  pop() { tone(300, 900, 0.1, 'sine', 0.15); },
};
