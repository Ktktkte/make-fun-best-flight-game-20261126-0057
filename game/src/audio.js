// Skylark Ridge Run — sound. One job: every sound the game makes, synthesized
// live with WebAudio. No audio files, no network, and silence until the pilot
// first touches a control (browsers demand a gesture before audio starts).

let ctx = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

/** Start the audio graph on the first user gesture. Safe to call repeatedly. */
export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    ctx = new AudioContext();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 52;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
  } catch {
    ctx = null;
  }
}

/** Set the engine hum from throttle (0..1) and speed. Silent when flying is off. */
export function setEngine(throttle, speed, flying) {
  if (!ctx || !engineOsc || !engineGain) return;
  const target = !flying || muted ? 0 : 0.035 + throttle * 0.05;
  engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
  engineOsc.frequency.setTargetAtTime(46 + throttle * 42 + speed * 0.22, ctx.currentTime, 0.1);
}

function tone(freq, dur, type, vol, when = 0) {
  if (!ctx || muted) return;
  try {
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  } catch {
    // Audio is decoration; a failure never breaks the game.
  }
}

/** Two-note chime for flying through a ring. */
export function ringSound(perfect) {
  tone(660, 0.16, 'sine', 0.16);
  tone(990, 0.24, 'sine', 0.16, 0.09);
  if (perfect) tone(1320, 0.3, 'sine', 0.14, 0.18);
}

/** Bright pickup ping for a star or a fuel can. */
export function pickupSound() {
  tone(880, 0.1, 'triangle', 0.14);
  tone(1174, 0.18, 'triangle', 0.14, 0.07);
}

/** Dull thud for clipping a balloon or a bird. */
export function thudSound() {
  tone(140, 0.22, 'square', 0.12);
  tone(90, 0.3, 'sawtooth', 0.1, 0.05);
}

/** Crash: noise burst plus a falling tone. */
export function crashSound() {
  if (!ctx || muted) return;
  try {
    const dur = 0.7;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.25;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  } catch {
    // ignore
  }
  tone(220, 0.6, 'sawtooth', 0.12);
  tone(110, 0.8, 'sawtooth', 0.1, 0.1);
}

/** Little landing jingle. */
export function landingSound() {
  [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.14, i * 0.11));
}

/** Toggle mute (key M). Returns the new muted state. */
export function toggleMute() {
  muted = !muted;
  if (engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  return muted;
}
