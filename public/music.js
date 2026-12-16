// The intro theme: an original piece in D minor for horns, strings and war drums, synthesised in the browser (no audio files).
const BEAT = 60 / 92;
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

// [MIDI note, start beat, length in beats]
const MELODY = [
  [62, 4, 1.5], [65, 5.5, 0.5], [69, 6, 2], [67, 8, 1], [65, 9, 1], [64, 10, 2],
  [65, 12, 1.5], [67, 13.5, 0.5], [69, 14, 1], [72, 15, 1], [69, 16, 3], [69, 19, 1],
  [74, 20, 2], [72, 22, 1], [70, 23, 1], [69, 24, 1.5], [67, 25.5, 0.5], [65, 26, 2],
  [67, 28, 1], [69, 29, 1], [64, 30, 2], [62, 32, 4]
];
const CHORDS = [   // one per bar of four beats
  [50, 57, 62], [50, 57, 65], [48, 55, 64], [53, 57, 60], [50, 57, 62], [46, 53, 62], [53, 60, 65], [45, 52, 61], [50, 57, 62]
];
export const LENGTH = 36 * BEAT + 2.5;

export function compose(ctx, out, t0) {
  const at = (beat) => t0 + beat * BEAT;
  function voice(type, freq, start, len, peak, attack, cutoff, detune = 0) {
    const osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    osc.type = type; osc.frequency.value = freq; osc.detune.value = detune;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 0.4, start);
    filter.frequency.linearRampToValueAtTime(cutoff, start + attack * 2);   // the brass opens up as it is blown
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    gain.gain.setValueAtTime(peak, start + Math.max(attack, len - 0.1));
    gain.gain.linearRampToValueAtTime(0, start + len + 0.25);
    osc.connect(filter).connect(gain).connect(out);
    osc.start(start); osc.stop(start + len + 0.3);
  }
  for (const [n, beat, len] of MELODY) for (const d of [-6, 6]) voice('sawtooth', hz(n), at(beat), len * BEAT * 0.95, 0.075, 0.06, 2200, d);
  CHORDS.forEach((chord, bar) => {
    for (const n of chord) voice('sawtooth', hz(n), at(bar * 4), 4 * BEAT, 0.026, 0.5, 900, (n % 3 - 1) * 7);
    voice('triangle', hz(chord[0] - 12), at(bar * 4), 4 * BEAT, 0.16, 0.08, 600);
  });

  const noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate), data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  function drum(beat, peak) {
    const start = at(beat), osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.setValueAtTime(120, start); osc.frequency.exponentialRampToValueAtTime(45, start + 0.25);
    gain.gain.setValueAtTime(peak, start); gain.gain.exponentialRampToValueAtTime(0.001, start + 0.6);
    osc.connect(gain).connect(out); osc.start(start); osc.stop(start + 0.65);
    const hit = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g2 = ctx.createGain();
    hit.buffer = noise; filter.type = 'lowpass'; filter.frequency.value = 700;
    g2.gain.setValueAtTime(peak * 0.5, start); g2.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
    hit.connect(filter).connect(g2).connect(out); hit.start(start); hit.stop(start + 0.2);
  }
  for (const b of [0, 1, 2, 2.5, 3, 3.25, 3.5, 3.75]) drum(b, 0.25 + b * 0.07);   // opening roll
  for (let bar = 1; bar < 8; bar++) for (const [b, p] of [[0, 0.5], [1.5, 0.22], [2, 0.38], [3, 0.22], [3.5, 0.26]]) drum(bar * 4 + b, p);
  drum(32, 0.6);
}

// Starts the theme. Returns a handle with stop(). Browsers only allow this after a tap or key press.
export function playTheme(onEnd) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  const ctx = new AudioContext(), master = ctx.createGain(), squash = ctx.createDynamicsCompressor();
  master.gain.value = 0.7;
  master.connect(squash).connect(ctx.destination);
  compose(ctx, master, ctx.currentTime + 0.1);
  let done = false;
  const stop = () => {
    if (done) return;
    done = true; clearTimeout(timer);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    setTimeout(() => ctx.close(), 500);
    onEnd();
  };
  const timer = setTimeout(stop, LENGTH * 1000);
  ctx.resume();
  return { stop };
}
