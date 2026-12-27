/* Alle Klänge werden live mit WebAudio erzeugt. */
let ctx, master, wet, musicGain, sfxGain, noiseBuf, musicTimer;
let soundOn = true, musicOn = true;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(comp);
  sfxGain = ctx.createGain(); sfxGain.gain.value = soundOn ? 1 : 0; sfxGain.connect(master);
  musicGain = ctx.createGain(); musicGain.gain.value = musicOn ? 0.5 : 0; musicGain.connect(master);
  // Hall einer großen Halle
  const conv = ctx.createConvolver();
  const len = ctx.sampleRate * 2.8;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  conv.buffer = ir;
  wet = ctx.createGain(); wet.gain.value = 0.35;
  wet.connect(conv); conv.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const n = noiseBuf.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  startMusic();
}

export function setSound(v) { soundOn = v; if (ctx) sfxGain.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.05); }
export function setMusic(v) { musicOn = v; if (ctx) musicGain.gain.setTargetAtTime(v ? 0.5 : 0, ctx.currentTime, 0.3); }

function env(t, peak, attack, dur, out, reverb) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out || sfxGain);
  if (reverb !== false) { const s = ctx.createGain(); s.gain.value = out === musicGain ? 0.6 : 1; g.connect(s); s.connect(wet); }
  return g;
}
function tone(t, freq, type, peak, attack, dur, opts = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + (opts.slide || dur));
  o.detune.value = opts.detune || 0;
  let node = o;
  if (opts.lp) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(opts.lp * 0.3, t);
    f.frequency.linearRampToValueAtTime(opts.lp, t + attack * 2 + 0.05);
    f.frequency.linearRampToValueAtTime(opts.lp * 0.4, t + dur);
    o.connect(f); node = f;
  }
  node.connect(env(t, peak, attack, dur, opts.out));
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(t, type, freq, peak, attack, dur, opts = {}) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = opts.q || 0.8;
  f.frequency.setValueAtTime(freq, t);
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  s.connect(f); f.connect(env(t, peak, attack, dur, opts.out));
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function drum(t, peak, out) {
  tone(t, 110, 'sine', peak, 0.005, 0.7, { to: 36, slide: 0.35, out });
  noise(t, 'lowpass', 420, peak * 0.6, 0.004, 0.25, { out });
}
function brass(t, freqs, dur, peak, out) {
  for (const f of freqs) for (const d of [-9, 0, 8]) tone(t, f, 'sawtooth', peak / freqs.length, 0.09, dur, { detune: d, lp: 2200, out });
}

const FX = {
  select(t) { tone(t, 880, 'sine', 0.12, 0.004, 0.5); tone(t, 1320, 'sine', 0.07, 0.004, 0.7); },
  lift(t) { noise(t, 'bandpass', 500, 0.12, 0.08, 0.35, { to: 1600 }); },
  move(t) { drum(t, 0.45); noise(t, 'bandpass', 2200, 0.25, 0.002, 0.07, { q: 2 }); tone(t, 190, 'triangle', 0.2, 0.002, 0.18, { to: 90 }); },
  capture(t) {
    drum(t, 0.95);
    for (const f of [523, 1187, 1873, 2741, 3911]) tone(t, f * (1 + Math.random() * 0.02), 'square', 0.035, 0.002, 0.9, { lp: 6000 });
    noise(t, 'highpass', 1800, 0.4, 0.002, 0.3);
    noise(t + 0.04, 'lowpass', 900, 0.35, 0.02, 0.9, { to: 120 });
  },
  check(t) { drum(t, 0.7); brass(t, [146.8, 207.7], 0.9, 0.28); brass(t + 0.22, [138.6, 196], 1.1, 0.3); },
  castle(t) { FX.move(t); FX.move(t + 0.22); },
  promote(t) { [392, 494, 587, 784, 988].forEach((f, i) => tone(t + i * 0.09, f, 'triangle', 0.18, 0.02, 1.2)); noise(t, 'bandpass', 800, 0.2, 0.3, 1.1, { to: 5000 }); },
  rotate(t) { noise(t, 'lowpass', 180, 0.6, 0.35, 1.7, { to: 500 }); noise(t + 0.1, 'bandpass', 700, 0.12, 0.5, 1.3, { to: 300, q: 3 }); drum(t + 1.45, 0.7); },
  start(t) { drum(t, 0.8); drum(t + 0.3, 0.6); drum(t + 0.6, 1); brass(t + 0.6, [98, 146.8, 196], 1.8, 0.32); },
  victory(t) {
    [[196, 246.9, 293.7], [220, 261.6, 329.6], [246.9, 293.7, 370], [293.7, 392, 493.9, 587.3]].forEach((c, i) => {
      const at = t + i * 0.42;
      brass(at, c, i === 3 ? 2.6 : 0.55, 0.38); drum(at, 0.7);
    });
    for (let i = 0; i < 14; i++) drum(t + 1.3 + i * 0.07, 0.15 + i * 0.03);
  },
  defeat(t) { brass(t, [146.8, 174.6, 220], 1, 0.3); brass(t + 0.8, [130.8, 155.6, 196], 1, 0.3); brass(t + 1.6, [73.4, 110, 146.8], 2.8, 0.36); drum(t, 0.6); drum(t + 0.8, 0.7); drum(t + 1.6, 1); },
  good(t) { [587, 740, 880].forEach((f, i) => tone(t + i * 0.08, f, 'triangle', 0.16, 0.01, 0.8)); },
  bad(t) { tone(t, 155, 'sawtooth', 0.2, 0.01, 0.5, { lp: 900 }); tone(t + 0.14, 116, 'sawtooth', 0.22, 0.01, 0.7, { lp: 700 }); }
};

export function play(name) {
  if (!ctx || !soundOn) return;
  FX[name](ctx.currentTime + 0.01);
}

/* Ruhiger Klangteppich: Bordun, Chor und ferne Trommeln */
function startMusic() {
  const chords = [[73.4, 110, 146.8, 174.6], [58.3, 116.5, 146.8, 174.6], [65.4, 98, 130.8, 164.8], [55, 110, 130.8, 164.8]];
  let step = 0, next = ctx.currentTime + 0.2;
  const bar = () => {
    if (!ctx || ctx.state !== 'running') return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.1;
    if (next - ctx.currentTime > 2) return;
    const c = chords[step % 4];
    for (const f of c) for (const d of [-7, 7]) tone(next, f, 'sawtooth', 0.028, 2.4, 8.5, { detune: d, lp: 650, out: musicGain });
    tone(next + 1, c[3] * 2, 'sine', 0.035, 2.5, 6.5, { out: musicGain });
    drum(next, 0.22, musicGain);
    if (step % 2) { drum(next + 5.2, 0.14, musicGain); drum(next + 5.6, 0.18, musicGain); }
    step++; next += 7.5;
  };
  clearInterval(musicTimer);
  musicTimer = setInterval(bar, 500);
}
document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });
