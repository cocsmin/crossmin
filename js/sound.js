// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Sound effects, synthesized live with the Web Audio API: no recordings, nothing to license.
// Paper sounds like a pencil and a rubber stamp; night sounds like glass and little bells.
import { settings } from './store.js';

let ctx = null;
const noiseBufs = new Map();

function audio() {
  if (!settings.sound) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    // iPhone: an ambient session follows the silent switch and doesn't stop your music.
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
    ctx = new AC();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {}); // suspended, or 'interrupted' on iPhone after a call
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
const NOTE = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI note number to Hz

const SOUNDS = {
  key: (c) => night()
    ? tone(c, { f: 2100 + Math.random() * 300, f2: 1800, dur: 0.05, vol: 0.022 })
    : noise(c, { freq: 2800 + Math.random() * 900, dur: 0.022, vol: 0.09 }),
  del: (c) => night()
    ? tone(c, { f: 900, f2: 650, dur: 0.06, vol: 0.022 })
    : noise(c, { freq: 1500, dur: 0.04, vol: 0.08, q: 0.6 }),
  hint: (c) => [76, 80, 83].forEach((n, i) => tone(c, { f: NOTE(n), at: i * 0.06, dur: 0.35, vol: 0.035 })),
  ok: (c) => [79, 86].forEach((n, i) => tone(c, { f: NOTE(n), at: i * 0.08, dur: 0.3, vol: 0.04 })),
  wrong: (c) => [62, 57].forEach((n, i) => tone(c, { f: NOTE(n), at: i * 0.11, dur: 0.22, type: 'triangle', vol: 0.06 })),
  solve: (c) => {
    if (night()) {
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
