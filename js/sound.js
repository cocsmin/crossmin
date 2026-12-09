// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Sound effects, synthesized live with the Web Audio API: no recordings, nothing to license.
// Paper sounds like a pencil and a rubber stamp; night types with soft, round notes and celebrates with little bells;
// the kawaii skin types with soft bubbles and says mew when you solve.
import { settings } from './store.js';

let ctx = null, stale = false, resumedAt = 0;
const noiseBufs = new Map();

// iPhone: after the screen locks, the old audio can stay silent for good, even while it claims to be running.
// So once the page has been hidden (or the audio was interrupted, or a wake-up didn't take), the next tap starts fresh audio.
document.addEventListener('visibilitychange', () => { if (document.hidden) stale = true; });
addEventListener('pagehide', () => { stale = true; });

function audio() {
  if (!settings.sound) return null;
  const stuck = ctx && ctx.state !== 'running' && resumedAt && performance.now() - resumedAt > 1000;
  if (ctx && (stale || stuck || ctx.state === 'interrupted' || ctx.state === 'closed')) {
    ctx.close().catch(() => {});
    ctx = null;
    noiseBufs.clear();
  }
  stale = false;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    // iPhone: an ambient session follows the silent switch and doesn't stop your music.
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
    const c = new AC();
    c.onstatechange = () => { if (c.state === 'interrupted') stale = true; else if (c.state === 'running') resumedAt = 0; };
    ctx = c;
    resumedAt = 0;
  }
  if (ctx.state !== 'running') {
    if (!resumedAt) resumedAt = performance.now();
    ctx.resume().catch(() => {});
  }
  return ctx;
}
// Phones only let audio start inside a real tap (pointerup or touchend, not pointerdown), so wake it up there.
for (const t of ['pointerup', 'touchend', 'keydown']) addEventListener(t, () => settings.sound && audio(), { capture: true, passive: true });

function tone(c, { f, f2 = f, at = 0, dur = 0.12, type = 'sine', vol = 0.06, attack = 0.004 }) {
  const t0 = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(c, { at = 0, dur = 0.03, vol = 0.05, freq = 3000, q = 0.9, type = 'bandpass' }) {
  const key = Math.round(dur * 1000);
  if (!noiseBufs.has(key)) {
    const len = Math.ceil(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    noiseBufs.set(key, buf);
  }
  const src = c.createBufferSource(), filt = c.createBiquadFilter(), g = c.createGain();
  src.buffer = noiseBufs.get(key);
  filt.type = type; filt.frequency.value = freq; filt.Q.value = q;
  g.gain.value = vol;
  src.connect(filt).connect(g).connect(c.destination);
  src.start(c.currentTime + at);
}

const night = () => document.documentElement.dataset.theme === 'night';
const kawaii = () => document.documentElement.dataset.skin === 'kawaii';
const NOTE = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI note number to Hz

const SOUNDS = {
  // Night keys: one pure, rounded note, like a soft drop of water. No noise (that reads as scratchy),
  // and a gentle 10 ms swell so it never ticks.
  // Kawaii: a soft bubble that pops upward (typing) or down (deleting), never high or sharp.
  key: (c) => kawaii() ? tone(c, { f: 587, f2: 698, dur: 0.09, vol: 0.03, attack: 0.008 })
    : night()
    ? tone(c, { f: 523, f2: 494, dur: 0.12, vol: 0.035, attack: 0.01 })
    : noise(c, { freq: 2800 + Math.random() * 900, dur: 0.022, vol: 0.09 }),
  del: (c) => kawaii() ? tone(c, { f: 659, f2: 523, dur: 0.09, vol: 0.03, attack: 0.008 })
    : night()
    ? tone(c, { f: 392, f2: 370, dur: 0.12, vol: 0.035, attack: 0.01 })
    : noise(c, { freq: 1500, dur: 0.04, vol: 0.08, q: 0.6 }),
  hint: (c) => [76, 80, 83].forEach((n, i) => tone(c, { f: NOTE(n), at: i * 0.06, dur: 0.35, vol: 0.035 })),
  ok: (c) => [79, 86].forEach((n, i) => tone(c, { f: NOTE(n), at: i * 0.08, dur: 0.3, vol: 0.04 })),
  wrong: (c) => [62, 57].forEach((n, i) => tone(c, { f: NOTE(n), at: i * 0.11, dur: 0.22, type: 'triangle', vol: 0.06 })),
  solve: (c) => {
    if (kawaii()) {
      // A little synthesized "mew" (a gliding, slightly wobbly tone through a soft filter), then twinkles.
      const t0 = c.currentTime, o = c.createOscillator(), lfo = c.createOscillator(), wob = c.createGain(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(560, t0);
      o.frequency.exponentialRampToValueAtTime(880, t0 + 0.12);
      o.frequency.exponentialRampToValueAtTime(500, t0 + 0.5);
      lfo.frequency.value = 7; wob.gain.value = 14;
      lfo.connect(wob).connect(o.frequency);
      f.type = 'lowpass'; f.frequency.value = 1800; f.Q.value = 3;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.07, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
      o.connect(f).connect(g).connect(c.destination);
      [o, lfo].forEach((x) => { x.start(t0); x.stop(t0 + 0.6); });
      [76, 79, 83, 88].forEach((n, i) => tone(c, { f: NOTE(n), at: 0.55 + i * 0.07, dur: 0.8, vol: 0.03 }));
    } else if (night()) {
      // Little bells climbing a pentatonic scale, like stars coming out.
      [72, 74, 76, 79, 81, 84, 86, 88].forEach((n, i) => tone(c, { f: NOTE(n), at: i * 0.075, dur: 1.1, vol: 0.035 }));
    } else {
      // The stamp lands (a thump), then a small chord.
      noise(c, { freq: 220, dur: 0.12, vol: 0.5, type: 'lowpass', q: 0.7 });
      tone(c, { f: 120, f2: 55, dur: 0.2, vol: 0.22 });
      [60, 64, 67, 72].forEach((n) => tone(c, { f: NOTE(n), at: 0.32, dur: 0.9, type: 'triangle', vol: 0.03 }));
    }
  },
};

export function sound(name) {
  const c = audio();
  if (c) try { SOUNDS[name](c); } catch {}
}
