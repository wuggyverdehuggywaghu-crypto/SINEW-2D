// All sound is synthesised, so the game ships no audio files.
let ctx, master, drone, noiseBuf;
let volume = 0.8;

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  drone = ctx.createGain();
  drone.gain.value = 0;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 170;
  lp.connect(drone);
  drone.connect(master);
  for (const f of [41, 41.6, 61.7]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(lp);
    o.start();
  }
}
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
export function suspend(on) { if (ctx) on ? ctx.suspend() : ctx.resume(); }
export function setDrone(v) { if (drone) drone.gain.setTargetAtTime(v, ctx.currentTime, 0.8); }

function out(vol, pan, len, attack = 0.005) {
  const g = ctx.createGain(), t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p);
    p.connect(master);
  } else g.connect(master);
  return g;
}
function tone(type, f0, f1, len, vol, pan = 0, attack) {
  if (!ctx) return;
  const o = ctx.createOscillator(), t = ctx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + len);
  o.connect(out(vol, pan, len, attack));
  o.start();
  o.stop(t + len + 0.05);
}
function hiss(freq, q, len, vol, pan = 0, attack) {
  if (!ctx) return;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = noiseBuf;
  s.loop = true;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  s.connect(f);
  f.connect(out(vol, pan, len, attack));
  s.start();
  s.stop(ctx.currentTime + len + 0.05);
}

export const sfx = {
  step: (loud) => hiss(260 + Math.random() * 120, 1.2, 0.11, 0.35 * loud),
  ember: () => { tone('sine', 620, 940, 0.25, 0.22); tone('triangle', 930, 1400, 0.4, 0.1); },
  stash: () => { tone('triangle', 330, 495, 0.3, 0.25); hiss(900, 2, 0.2, 0.2); },
  oil: () => { tone('sine', 180, 320, 0.35, 0.25); hiss(500, 3, 0.3, 0.2); },
  lamp: (on) => { hiss(on ? 2200 : 1200, 4, 0.08, 0.5); tone('square', on ? 420 : 240, on ? 520 : 180, 0.05, 0.05); },
  buy: () => { tone('triangle', 440, 440, 0.12, 0.2); setTimeout(() => tone('triangle', 660, 660, 0.25, 0.2), 90); },
  no: () => tone('square', 150, 110, 0.18, 0.08),
  lift: () => { tone('sawtooth', 50, 95, 2.2, 0.25, 0, 0.3); hiss(300, 1, 2.2, 0.25, 0, 0.3); },
  hit: () => { hiss(3200, 1, 0.5, 0.8); tone('sawtooth', 190, 40, 0.8, 0.4); },
  bell: () => { tone('sine', 196, 194, 3, 0.35); tone('sine', 523, 520, 2, 0.12); },
  heart: (v) => { tone('sine', 62, 38, 0.16, 0.6 * v); setTimeout(() => tone('sine', 55, 35, 0.18, 0.45 * v), 170); },
  hush: (v, p) => hiss(420, 5, 1.1, 0.7 * v, p, 0.4),
  vesper: (v, p) => { for (let i = 0; i < 5; i++) setTimeout(() => hiss(1500, 3, 0.07, 0.6 * v, p), i * 60); },
  pane: (v, p) => tone('sine', 1700 + Math.random() * 700, 1300, 0.7, 0.16 * v, p, 0.05),
  alert: (v, p) => tone('sawtooth', 120, 310, 0.6, 0.3 * v, p, 0.08),
};
