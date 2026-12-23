// Sound effects made from arithmetic alone (no audio files), so the skill ships with no
// sounds that need a licence. mixTrack() takes a list of { t, name, dur?, gain? } events and
// returns one mono track of samples between -1 and 1.

export const SAMPLE_RATE = 44100;
const SR = SAMPLE_RATE;
const TAU = Math.PI * 2;

// Repeatable noise.
function noiseSource(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

// A tone whose pitch and loudness are given as functions of time (seconds).
function voice(dur, pitch, loud, shape = 'sine') {
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    phase += (TAU * pitch(t)) / SR;
    let v;
    if (shape === 'saw') {
      const p = (phase / TAU) % 1;
      v = 2 * p - 1;
    } else if (shape === 'soft') {
      v = Math.sin(phase) + 0.35 * Math.sin(2 * phase) + 0.15 * Math.sin(3 * phase);
    } else {
      v = Math.sin(phase);
    }
    out[i] = v * loud(t);
  }
  return out;
}

// Noise passed through a simple low-pass filter whose openness (0..1) changes over time.
function hiss(dur, open, loud, seed = 1) {
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  const rnd = noiseSource(seed);
  let y = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    y += Math.max(0.001, Math.min(1, open(t))) * (rnd() - y);
    out[i] = y * loud(t);
  }
  return out;
}

function lowPass(buf, amount) {
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += amount * (buf[i] - y);
    buf[i] = y;
  }
  return buf;
}

function add(target, src, at = 0, gain = 1) {
  const start = Math.floor(at * SR);
  for (let i = 0; i < src.length && start + i < target.length; i++) target[start + i] += src[i] * gain;
  return target;
}

const pluck = (attack, decay) => (t) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));
const swell = (dur) => (t) => Math.sin((Math.PI * t) / dur) ** 2;
const blank = (dur) => new Float32Array(Math.floor(dur * SR));

const SOUNDS = {
  // air rushing past
  whoosh(dur = 0.3) {
    return hiss(dur, (t) => 0.04 + 0.4 * Math.sin((Math.PI * t) / dur) ** 2, swell(dur), 11);
  },
  // two rising beeps: "uh-oh, I need to go"
  alarm() {
    const out = blank(0.2);
    add(out, voice(0.08, () => 880, pluck(0.004, 0.05), 'soft'), 0, 0.5);
    add(out, voice(0.1, () => 1175, pluck(0.004, 0.06), 'soft'), 0.09, 0.5);
    return out;
  },
  // quick little footsteps for as long as asked
  patter(dur = 0.6) {
    const out = blank(dur);
    const rate = 12;
    for (let k = 0; k < dur * rate; k++) {
      add(out, hiss(0.03, () => 0.25, pluck(0.002, 0.008), 20 + k), k / rate, 0.9);
      add(out, voice(0.03, () => 190 + (k % 2) * 40, pluck(0.002, 0.01)), k / rate, 0.5);
    }
    return out;
  },
  // a trolley rolling: low rumble for as long as asked
  roll(dur = 0.6) {
    return hiss(dur, () => 0.02, (t) => Math.min(1, t / 0.05, (dur - t) / 0.05) * (0.8 + 0.2 * Math.sin(TAU * 17 * t)), 31);
  },
  // a springy cartoon bounce
  boing() {
    return voice(0.35, (t) => 170 + 320 * Math.exp(-5 * t) + 28 * Math.sin(TAU * 26 * t), pluck(0.004, 0.13));
  },
  // a rising whistle for a jump
  leap() {
    return voice(0.2, (t) => 480 + 4600 * t, swell(0.2));
  },
  // a short dull knock
  bonk() {
    const out = blank(0.2);
    add(out, voice(0.2, (t) => 150 * Math.exp(-9 * t) + 60, pluck(0.002, 0.06)), 0, 1);
    add(out, hiss(0.03, () => 0.5, pluck(0.001, 0.008), 41), 0, 0.5);
    return out;
  },
  // rubber being forced through a gap, for as long as asked
  squeak(dur = 0.5) {
    return voice(dur, (t) => 1350 + 420 * Math.sin(TAU * 6 * t) + 500 * (t / dur), (t) => Math.abs(Math.sin(TAU * 11 * t)) ** 0.5 * Math.min(1, t / 0.02, (dur - t) / 0.03));
  },
  // something springing free
  pop() {
    return voice(0.09, (t) => 280 + 9000 * t, pluck(0.002, 0.03));
  },
  // a long falling whistle: somebody dropping a long way
  fall(dur = 0.6) {
    return voice(dur, (t) => 1900 * Math.exp((-2.2 * t) / dur) + 40 * Math.sin(TAU * 7 * t), (t) => Math.min(1, t / 0.03, (dur - t) / 0.08) * 0.8);
  },
  // something frying, for as long as asked
  sizzle(dur = 0.5) {
    return hiss(dur, (t) => 0.75 + 0.2 * Math.sin(TAU * 31 * t), (t) => Math.min(1, t / 0.04, (dur - t) / 0.06) * (0.55 + 0.45 * Math.abs(Math.sin(TAU * 23 * t))), 53);
  },
  // a small dog: two quick barks
  bark() {
    const out = blank(0.3);
    for (const at of [0, 0.15]) {
      add(out, voice(0.1, (t) => 520 - 1800 * t, pluck(0.004, 0.035), 'saw'), at, 0.45);
      add(out, hiss(0.06, () => 0.3, pluck(0.002, 0.02), 57), at, 0.4);
    }
    return lowPass(out, 0.35);
  },
  // a camera shutter
  shutter() {
    const out = blank(0.12);
    add(out, hiss(0.02, () => 0.9, pluck(0.001, 0.006), 61), 0, 0.9);
    add(out, hiss(0.03, () => 0.6, pluck(0.001, 0.01), 62), 0.06, 0.8);
    return out;
  },
  // two short sniffs
  sniff() {
    const out = blank(0.34);
    for (const at of [0, 0.17]) add(out, hiss(0.12, (t) => 0.1 + 2.5 * t, swell(0.12), 63), at, 0.9);
    return out;
  },
  // a small bell: the refrigerator light comes on
  ding() {
    const out = blank(0.7);
    add(out, voice(0.7, () => 1568, pluck(0.002, 0.22)), 0, 0.6);
    add(out, voice(0.7, () => 3136, pluck(0.002, 0.12)), 0, 0.25);
    return out;
  },
  // winding up for a charge: a rising growl for as long as asked
  rev(dur = 0.3) {
    return lowPass(voice(dur, (t) => 70 + 190 * (t / dur) ** 2, (t) => Math.min(1, t / 0.03) * (0.5 + 0.5 * (t / dur)), 'saw'), 0.2);
  },
  // a wall giving way
  crash() {
    const out = blank(0.9);
    add(out, hiss(0.9, (t) => 0.6 * Math.exp(-4 * t) + 0.05, pluck(0.002, 0.22), 51), 0, 1);
    add(out, voice(0.35, (t) => 75 * Math.exp(-6 * t) + 38, pluck(0.002, 0.12)), 0, 1.1);
    const rnd = noiseSource(52);
    for (let k = 0; k < 9; k++) {
      const f = 900 + 2200 * Math.abs(rnd());
      add(out, voice(0.08, () => f, pluck(0.001, 0.02)), 0.05 + 0.6 * Math.abs(rnd()), 0.22);
    }
    return out;
  },
  // the toilet did not arrive in time
  fart() {
    const dur = 0.42;
    return lowPass(voice(dur, (t) => 92 - 40 * t + 14 * Math.sin(TAU * 8 * t), (t) => (0.65 + 0.35 * Math.sign(Math.sin(TAU * 31 * t))) * Math.min(1, t / 0.01, (dur - t) / 0.08), 'saw'), 0.12);
  },
  // water going down
  flush() {
    const dur = 0.55;
    return hiss(dur, (t) => 0.35 * Math.exp(-3 * t) + 0.02, (t) => Math.min(1, t / 0.03) * Math.exp(-2.2 * t) * (0.8 + 0.2 * Math.sin(TAU * 9 * t)), 61);
  },
  // the stamp hitting the screen
  stamp() {
    const out = blank(0.25);
    add(out, voice(0.25, (t) => 95 * Math.exp(-10 * t) + 42, pluck(0.002, 0.07)), 0, 1.1);
    add(out, hiss(0.04, () => 0.7, pluck(0.001, 0.01), 71), 0, 0.5);
    return out;
  },
  // a cheerful rising chime
  good() {
    const out = blank(0.75);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => add(out, voice(0.5, () => f, pluck(0.004, 0.16), 'soft'), k * 0.07, 0.42));
    return out;
  },
  // two wooden knocks: "that was close"
  barely() {
    const out = blank(0.5);
    add(out, voice(0.16, () => 659.25, pluck(0.003, 0.05), 'soft'), 0, 0.5);
    add(out, voice(0.3, () => 587.33, pluck(0.003, 0.1), 'soft'), 0.14, 0.5);
    return out;
  },
  // a sad trombone: three falling notes
  fail() {
    const out = blank(0.95);
    const notes = [[233.08, 0.16], [220, 0.16], [196, 0.55]];
    let at = 0;
    for (const [f, d] of notes) {
      const note = lowPass(voice(d, (t) => f * (1 - 0.03 * (t / d)) + 3.5 * Math.sin(TAU * 6 * t), (t) => Math.min(1, t / 0.02, (d - t) / 0.05), 'saw'), 0.16);
      add(out, note, at, 0.9);
      at += d + 0.02;
    }
    return out;
  },
  // a tiny click as each row of the score card appears
  tick() {
    return voice(0.04, () => 1100, pluck(0.001, 0.012));
  },
  // the final score: a held bright chord
  tada() {
    const out = blank(1.0);
    [523.25, 659.25, 783.99].forEach((f) => add(out, voice(1.0, () => f, pluck(0.006, 0.35), 'soft'), 0.08, 0.36));
    add(out, voice(0.1, () => 392, pluck(0.004, 0.05), 'soft'), 0, 0.4);
    return out;
  },
};

// Loudness of each sound relative to the others.
const LEVELS = {
  whoosh: 0.45, alarm: 0.4, patter: 0.3, roll: 0.9, boing: 0.5, leap: 0.3, bonk: 0.8, squeak: 0.22, pop: 0.5,
  ding: 0.45, rev: 0.5, crash: 0.9, fart: 0.8, flush: 0.6, stamp: 0.9, good: 0.5, barely: 0.5, fail: 0.5, tick: 0.3, tada: 0.5,
};

export const SOUND_NAMES = Object.keys(SOUNDS);

export function mixTrack(events, totalSeconds) {
  const track = new Float32Array(Math.ceil(totalSeconds * SR));
  for (const e of events) {
    const make = SOUNDS[e.name];
    if (!make) throw new Error(`unknown sound "${e.name}"`);
    add(track, make(e.dur), Math.max(0, e.t), (LEVELS[e.name] ?? 0.5) * (e.gain ?? 1));
  }
  // Keep the loudest moment just below full scale.
  let peak = 0;
  for (let i = 0; i < track.length; i++) peak = Math.max(peak, Math.abs(track[i]));
  if (peak > 0.89) for (let i = 0; i < track.length; i++) track[i] *= 0.89 / peak;
  return track;
}

// The samples as a 16-bit WAV file (returns a Uint8Array).
export function toWav(track) {
  const bytes = new Uint8Array(44 + track.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF');
  view.setUint32(4, 36 + track.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SR, true);
  view.setUint32(28, SR * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, track.length * 2, true);
  for (let i = 0; i < track.length; i++) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, track[i])) * 32767), true);
  return bytes;
}
