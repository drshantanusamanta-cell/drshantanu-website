// Animated header: ECG simulator, beating heart, blood vessel, typed conditions.
const root = document.getElementById('vitals');
const $ = (s) => root.querySelector(s);
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ ECG */
// Waves are asymmetric Gaussians: centre (s), width left, width right, amplitude (mV).
let waves = [], beats = [], segs = [], simT = 0, genT = 0, seg = null, drop = null;
const W = (c, l, r, a) => waves.push({ c, l, r, a });
const beat = (t, k = 1, dur = 0.32) => beats.push({ t, k, dur });
const atrial = (t, k = 1) => beats.push({ t, k, dur: 0.14, a: 1 });
const P = (t, a = 0.15) => { W(t, 0.024, 0.026, a); atrial(t + 0.02); };
const QRS = (t, k = 1) => { W(t - 0.027, 0.007, 0.007, -0.1 * k); W(t, 0.011, 0.011, 1.25 * k); W(t + 0.027, 0.008, 0.011, -0.27 * k); };
const Tw = (t, rr, a = 0.32) => { const q = 0.27 * Math.sqrt(Math.min(rr, 1.1)); W(t + q, 0.06 * Math.sqrt(rr), 0.038 * Math.sqrt(rr), a); };
const sinus = (t, rr) => { P(t - 0.15); QRS(t); Tw(t, rr); beat(t + 0.04, 1, 0.33 * Math.sqrt(rr)); };
const wide = (t, k = 1) => { W(t - 0.02, 0.03, 0.03, 1.05 * k); W(t + 0.035, 0.03, 0.035, 0.75 * k); W(t + 0.2, 0.06, 0.05, -0.62 * k); };

// each rhythm: step(t, state) places one cycle whose R wave is at t and returns the next R time
const R = [
  { id: 'nsr', name: 'Normal sinus rhythm', rate: '72 / min', note: 'Regular beat, a P wave before every QRS.',
    step: (t) => { const rr = 0.833 + rnd(-0.02, 0.02); sinus(t, rr); return t + rr; } },
  { id: 'af', name: 'Atrial fibrillation (AF)', rate: 'About 105 / min', note: 'Irregularly irregular, with no P waves.', af: 1,
    base: (t) => 0.055 * Math.sin(TAU * 6.1 * t + 1.4 * Math.sin(1.7 * t)) + 0.04 * Math.sin(TAU * 7.7 * t + 2 * Math.sin(1.1 * t)) + 0.025 * Math.sin(TAU * 4.7 * t),
    step: (t) => { const rr = rnd(0.38, 0.78); QRS(t, rnd(0.9, 1.08)); Tw(t, 0.6, 0.2); beat(t + 0.04, 0.8, 0.24); return t + rr; } },
  { id: 'vt', name: 'Ventricular tachycardia (VT)', rate: '180 / min', note: 'Fast, wide complexes. Medical emergency: call 112.', alert: 1,
    step: (t) => { wide(t, 1.02); beat(t + 0.04, 0.6, 0.2); return t + 0.333; } },
  { id: 'vf', name: 'Ventricular fibrillation (VF)', rate: 'No pulse', note: 'Cardiac arrest. Call 112, start CPR, use an AED.', alert: 1, vf: 1,
    base: (t) => { const a = 0.42 + 0.2 * Math.sin(1.3 * t) + 0.13 * Math.sin(2.9 * t + 1);
      return a * (Math.sin(TAU * 4.6 * t + 1.7 * Math.sin(2.3 * t)) + 0.55 * Math.sin(TAU * 6.3 * t + 2.2 * Math.sin(1.7 * t + 2)) + 0.35 * Math.sin(TAU * 3.1 * t + 1.1 * Math.sin(3.1 * t))); },
    step: (t) => t + 0.5 },
  { id: 'stemi', name: 'Acute ST elevation MI', rate: '96 / min', note: 'Lead V3, blocked LAD artery. Chest pain? Call 112 now.', alert: 1, mi: 1,
    step: (t) => { const rr = 0.625; P(t - 0.15, 0.1); W(t - 0.024, 0.009, 0.008, -0.22); W(t, 0.012, 0.016, 0.85);
      W(t + 0.06, 0.03, 0.05, 0.42); W(t + 0.15, 0.06, 0.05, 0.5); W(t + 0.235, 0.05, 0.036, 0.5); beat(t + 0.04, 0.65, 0.26); return t + rr; } },
  { id: 'svt', name: 'Supraventricular tachycardia (SVT)', rate: '190 / min', note: 'Fast, regular, narrow complexes.',
    step: (t) => { QRS(t, 0.9); W(t + 0.065, 0.01, 0.012, -0.12); W(t + 0.165, 0.035, 0.028, 0.24); beat(t + 0.03, 0.55, 0.18); atrial(t + 0.08, 0.5); return t + 0.316; } },
  { id: 'flutter', name: 'Atrial flutter, 4:1 block', rate: '75 / min', note: 'Saw-tooth flutter waves at 300 / min.',
    base: (t) => { const x = (t * 5) % 1; return 0.2 * (x < 0.72 ? 0.5 - x / 0.72 : -0.5 + (x - 0.72) / 0.28); },
    step: (t) => { QRS(t, 0.95); beat(t + 0.04, 0.95, 0.3); for (let i = 0; i < 4; i++) atrial(t + i * 0.2, 0.45); return t + 0.8; } },
  { id: 'pvc', name: 'Premature ventricular beats', rate: '72 / min', note: 'Early wide beats, each followed by a pause.',
    step: (t, s) => { const rr = 0.833; sinus(t, rr); s.n = (s.n || 0) + 1; if (s.n % 3) return t + rr;
      const e = t + 0.5; wide(e, 1.25); beat(e + 0.04, 0.45, 0.24); return t + 2 * rr; } },
  { id: 'chb', name: 'Complete heart block', rate: '38 / min', note: 'P waves and QRS complexes beat independently.', long: 2,
    step: (t, s) => { const rr = 1.58; s.p ??= t - 0.31; for (; s.p < t + rr - 0.31; s.p += 0.7) P(s.p, 0.17);
      W(t - 0.01, 0.022, 0.024, 0.9); W(t + 0.045, 0.018, 0.024, -0.4); W(t + 0.34, 0.075, 0.05, 0.3); beat(t + 0.05, 1.15, 0.38); return t + rr; } },
  { id: 'wencke', name: 'Wenckebach heart block', rate: '60 / min', note: 'PR interval lengthens until a beat drops.', long: 1,
    step: (t, s) => { const pp = 0.78, n = (s.n = ((s.n ?? -1) + 1) % 3); const pr = [0.17, 0.27, 0.33][n], p = t - pr;
      P(p); QRS(t); Tw(t, 0.8); beat(t + 0.04, 1, 0.3); if (n < 2) return p + pp + [0.17, 0.27, 0.33][n + 1];
      P(p + pp); return p + 2 * pp + 0.17; } },
  { id: 'tdp', name: 'Torsades de pointes', rate: '220 / min', note: 'QRS axis twists around the baseline. Emergency.', alert: 1,
    base: (t) => { const s = Math.sin(TAU * 3.7 * t), m = Math.sin(t * 1.35); return (0.2 + 0.72 * Math.sqrt(m * m + 0.02)) * s + 0.42 * m * (s * s - 0.45); },
    step: (t) => { beat(t, 0.3, 0.18); return t + 0.27; } },
];
let bag = [];
function nextRhythm() {
  if (!seg) return R[0];
  if (!bag.length) { bag = R.slice(); for (let i = bag.length; i--;) { const j = Math.random() * (i + 1) | 0; [bag[i], bag[j]] = [bag[j], bag[i]]; }
    if (bag[bag.length - 1] === seg.r) bag.unshift(bag.pop()); }
  return bag.pop();
}
function generate() {
  while (genT < simT + 1.5) {
    if (!seg || genT > seg.end) {
      const r = drop || nextRhythm(); drop = null; const t0 = seg ? genT - 0.05 : genT;
      if (seg) seg.stop = t0 + 0.1;
      seg = { r, t0: t0 + 0.1, end: t0 + 8.5 + (r.long || 0), stop: Infinity, s: {} }; segs.push(seg); genT = t0 + 0.62;
    }
    genT = seg.r.step(genT, seg.s);
  }
}
const FS = 250, N = FS * 14, buf = new Float32Array(N); let head = 0;
const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
function volt(t) {
  let v = 0.012 * Math.sin(t * 1.9);
  for (const w of waves) { const d = t - w.c, s = d < 0 ? w.l : w.r, z = d / s; if (z * z < 20) v += w.a * Math.exp(-0.5 * z * z); }
  for (const s of segs) if (s.r.base) v += s.r.base(t) * ease((t - s.t0) / 0.3) * (1 - ease((t - s.stop) / 0.25));
  return v;
}

let current = null;
const elName = $('.vx-name'), elNote = $('.vx-note');
function show(s) {
  current = s; elName.textContent = s.r.name;
  const b = document.createElement('b'); b.textContent = s.r.rate; elNote.replaceChildren(b, s.r.note);
  root.dataset.alert = s.r.alert || 0;
}
// mechanical state shared with the heart and the vessel
const mech = { v: 0, a: 0, vf: 0, af: 0, mi: 0, flow: 0.6, phase: 0 };
function advance(dt) {
  const t1 = simT + dt;
  generate();
  while (head / FS < t1) { buf[head % N] = volt(head / FS); head++; }
  for (const b of beats) if (!b.a && !b.done && b.t - 0.04 <= t1) { b.done = 1; if (!current?.r.vf) beep(current?.r); }
  simT = t1;
  for (const s of segs) if (s !== current && simT >= s.t0 && (!current || s.t0 > current.t0)) show(s);
  waves = waves.filter((w) => w.c > simT - 1); beats = beats.filter((b) => b.t > simT - 1); segs = segs.filter((s) => s.stop > simT - 14);
  let v = 0, a = 0;
  for (const b of beats) { const x = (simT - b.t) / b.dur; if (x > 0 && x < 1.6) { const y = b.k * ease(x / 0.35) * (1 - ease((x - 0.65) / 0.95)); b.a ? (a = Math.max(a, y)) : (v = Math.max(v, y)); } }
  mech.v = v; mech.a = a; const r = current?.r || R[0], k = Math.min(1, dt * 2.5);
  mech.vf += ((r.vf ? 1 : 0) - mech.vf) * k; mech.af += ((r.af ? 1 : 0) - mech.af) * k; mech.mi += ((r.mi ? 1 : 0) - mech.mi) * k * 0.5;
  mech.flow += ((r.vf ? 0.1 : 0.42 + 1.1 * v) - mech.flow) * Math.min(1, dt * 7);
  mech.phase += dt * (r.vf ? 0.25 : 0.55 + 0.9 * v);
}

/* ---------------------------------------------------------------- sound */
let ac = null, sound = false, alarmAt = 0;
function tone(f, len, g, at = 0) {
  if (!sound || !ac || ac.state !== 'running') return;
  const t = ac.currentTime + at, o = ac.createOscillator(), v = ac.createGain();
  o.type = 'sine'; o.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + 0.006);
  v.gain.setValueAtTime(g, t + len - 0.02); v.gain.linearRampToValueAtTime(0, t + len); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + len + 0.02);
}
const beep = (r) => tone(r?.alert ? 780 : 940, 0.085, 0.07);
function alarm() { if (current?.r.vf && simT > alarmAt) { alarmAt = simT + 1.5; [0, 0.18, 0.36].forEach((d, i) => tone([660, 660, 880][i], 0.13, 0.06, d)); } }

/* ------------------------------------------------------------- ECG paint */
const ecg = $('.vx-ecg'), ex = ecg.getContext('2d');
let EW = 0, EH = 0, box = 32, dpr = 1, mobile = false, tile = null;
function sizeEcg() {
  dpr = Math.min(devicePixelRatio || 1, 2); EW = ecg.clientWidth; EH = ecg.clientHeight; mobile = innerWidth < 768; box = mobile ? 24 : 32;
  ecg.width = EW * dpr; ecg.height = EH * dpr;
  tile = document.createElement('canvas'); const n = Math.round(box * dpr); tile.width = tile.height = n; const g = tile.getContext('2d');
  for (let i = 0; i < 5; i++) { g.fillStyle = i ? 'rgba(125,240,168,.055)' : 'rgba(125,240,168,.17)'; const p = Math.round(i * n / 5); g.fillRect(p, 0, 1, n); g.fillRect(0, p, n, 1); }
}
function paintEcg() {
  const c = ex, px = box / 0.2, mv = box * 2, x1 = mobile ? EW - 14 : EW * 0.8 - EH * 0.41, y0 = mobile ? EH - 44 : EH * 0.65;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, ecg.width, ecg.height);
  const n = tile.width, off = Math.round((simT * px * dpr) % n);
  c.save(); c.translate(-off, Math.round((y0 * dpr) % n) - n); c.fillStyle = c.createPattern(tile, 'repeat'); c.fillRect(0, mobile ? 255 * dpr : 0, ecg.width + n, ecg.height + n); c.restore();
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  // rhythm-change markers travel with the paper
  c.font = '600 13px Inter, sans-serif';
  for (const s of segs) { const x = x1 - (simT - s.t0) * px; if (x > x1 || x < 0 || s.t0 < 0.2) continue; c.fillStyle = 'rgba(232,238,248,.4)'; for (let y = y0 - mv * 1.45; y < y0 + mv * 0.75; y += 8) c.fillRect(x, y, 1, 4); }
  const m = Math.min(head - 1, Math.ceil(x1 / px * FS)); c.beginPath();
  for (let i = 0; i <= m; i++) { const k = head - 1 - i, x = x1 - (simT - k / FS) * px, y = y0 - buf[k % N] * mv; i ? c.lineTo(x, y) : c.moveTo(x, y); }
  c.lineJoin = 'round'; c.strokeStyle = 'rgba(95,255,155,.18)'; c.lineWidth = 7; c.stroke(); c.strokeStyle = '#83f7ae'; c.lineWidth = 2; c.stroke();
  const y = y0 - buf[(head - 1) % N] * mv, g = c.createRadialGradient(x1, y, 0, x1, y, 13); g.addColorStop(0, '#fff'); g.addColorStop(0.25, '#a5ffc6'); g.addColorStop(1, 'rgba(95,255,155,0)');
  c.fillStyle = g; c.fillRect(x1 - 13, y - 13, 26, 26);
}

/* ------------------------------------------------------------ 3D scenes */
let heart = null, vessel = null;
async function load3d() {
  try {
    const [T, m] = await Promise.all([import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js'), import('./scenes.js')]);
    vessel = m.makeVessel(T, $('.vx-cells'), $('.vx-wall')); const mesh = await import('./heart-mesh.js'); heart = m.makeHeart(T, $('.vx-heart canvas'), mesh);
    if (still || paused) { heart.draw(mech, simT); vessel.draw(mech, 0); }
  } catch (e) { console.warn('3D header unavailable', e); }
}

/* ---------------------------------------------------------------- typing */
const WORDS = ['HYPERTENSION', 'DIABETES', 'HYPOTHYROIDISM', 'HYPERTHYROIDISM', 'DYSLIPIDEMIA', 'ASTHMA', 'COPD', 'PNEUMONIA', 'URINARY TRACT INFECTION', 'ARTHRITIS',
  'CORONARY ARTERY DISEASE', 'HEART FAILURE', 'STROKE', 'FATTY LIVER', 'CHRONIC KIDNEY DISEASE', 'ANAEMIA', 'GOUT', 'DENGUE', 'TYPHOID', 'ACIDITY AND GERD', 'MIGRAINE', 'OBESITY'];
const word = $('.vx-word span'); let wi = -1, li = 0, dir = 1, wait = 0, wbag = [];
function type(dt) {
  if ((wait -= dt) > 0) return;
  if (dir > 0 && li === 0) { if (!wbag.length) wbag = WORDS.map((_, i) => i).filter((i) => i !== wi).sort(() => Math.random() - 0.5); wi = wbag.pop(); }
  li += dir; word.textContent = WORDS[wi].slice(0, li);
  if (dir > 0) { wait = rnd(0.05, 0.12); if (li === WORDS[wi].length) { dir = -1; wait = 1.5; } } else { wait = 0.032; if (li === 0) { dir = 1; wait = 0.35; } }
}

/* ------------------------------------------------------------------ loop */
let paused = still, visible = true, last = 0, raf = 0;
function frame(now) {
  raf = 0; const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; tick(dt);
  if (!paused && visible && !document.hidden) raf = requestAnimationFrame(frame);
}
function tick(dt) { advance(dt); alarm(); paintEcg(); type(dt); heart?.draw(mech, simT); vessel?.draw(mech, dt); }
function run() { if (!raf && !paused && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
const bPlay = $('.vx-play'), bSound = $('.vx-sound');
function label() {
  bPlay.innerHTML = paused ? '<i class="fa-solid fa-play"></i><span>Play</span>' : '<i class="fa-solid fa-pause"></i><span>Pause</span>';
  bPlay.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
  bSound.innerHTML = sound ? '<i class="fa-solid fa-volume-high"></i><span>Beep on</span>' : '<i class="fa-solid fa-volume-xmark"></i><span>Beep off</span>';
  bSound.setAttribute('aria-label', 'Heart monitor beep'); bSound.setAttribute('aria-pressed', sound);
}
bPlay.onclick = () => { paused = !paused; label(); run(); };
bSound.onclick = () => { sound = !sound; if (sound) { ac ??= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); if (paused) { paused = false; run(); } } label(); };
const resize = () => { sizeEcg(); heart?.resize(); vessel?.resize(); if (paused) { paintEcg(); heart?.draw(mech, simT); vessel?.draw(mech, 0); } };
let rw = 0; addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; resize(); } });
new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; run(); }).observe(root);
document.addEventListener('visibilitychange', run);
rw = innerWidth; sizeEcg(); label();
for (let i = 0; i < 160; i++) advance(0.05); // start with a full strip on screen
if (still) word.textContent = WORDS[0];
paintEcg(); run(); load3d();
// small hook used only for checking individual rhythms
window.__vitals = { tick, mech, R, jump(id) { drop = R.find((r) => r.id === id); seg.end = 0; for (let i = 0; i < 190; i++) advance(0.05); }, stop() { paused = true; }, get ready() { return !!(heart && vessel); } };
