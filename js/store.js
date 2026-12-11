// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Everything is saved in this browser's localStorage. If you're signed in, js/sync.js also keeps your puzzle saves
// in your account (it listens for the 'crossmin:saved' event below).
import { cleanName } from './challenge.js';
import { cleanSave } from './progress.js';

const KEY = 'crossmin:';

const read = (k, dflt) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? dflt; } catch { return dflt; } };
const write = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} };

export const DEFAULTS = { theme: 'night', autocheck: false, skipFilled: true, timer: true, sound: true, haptics: true, name: '' };
const THEMES = ['paper', 'night', 'auto'];
// Saved data is checked on the way in, so a corrupted or hand-edited save can't break a screen.
const savedSettings = read('settings', {});
export const settings = Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => {
  const s = savedSettings?.[k];
  return [k, typeof s === typeof v && (k !== 'theme' || THEMES.includes(s)) ? s : v];
}));
settings.name = cleanName(settings.name); // your name on challenge links
export const saveSettings = () => write('settings', settings);

// One-time (11 Dec 2026): December's dailies and Stellas were rebuilt so no word repeats within a week. Saves from the
// old grids are dropped instead of painting old letters onto new ones. Themed specials and collections are untouched.
if (!read('regen-2026-12', false)) {
  Object.keys(localStorage).filter((k) => /^crossmin:p:2026-12-\d\d(-stella)?$/.test(k)).forEach((k) => localStorage.removeItem(k));
  write('regen-2026-12', true);
}

const cleanProgress = cleanSave; // the same checks the server runs
// cells: the grid's square count. Progress saved for a different grid (a puzzle that was since rebuilt) doesn't count.
export const loadProgress = (id, cells) => {
  const p = cleanProgress(read(`p:${id}`, null));
  return p && (!cells || p.entries.length === cells) ? p : null;
};
export const saveProgress = (id, state) => {
  write(`p:${id}`, { ...state, updated: Date.now() });
  globalThis.dispatchEvent?.(new CustomEvent('crossmin:saved', { detail: id }));
};
// Every save on this device, checked, by puzzle id. And a write that keeps a copy exactly as given (from sync).
export const allSaves = () => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith(`${KEY}p:`))
  .map((k) => [k.slice(KEY.length + 2), cleanProgress(read(k.slice(KEY.length), null))]).filter(([, s]) => s));
export const putSave = (id, save) => write(`p:${id}`, save);

const hintCount = (h) => (h ? h.nudges + h.letters + h.words : 0);
export const usedHints = (state) => hintCount(state?.hints) > 0 || state?.revealed?.some(Boolean);

// Stats from real saved games only: solved count (dailies and Stellas), current daily streak and best time (7x7 dailies).
export function stats(index, today) {
  const dated = index.filter((e) => !e.theme && e.date <= today);
  const prog = Object.fromEntries(dated.map((e) => [e.id, loadProgress(e.id, e.mask.length)]));
  const daily = dated.filter((e) => !e.kind);
  const solved = daily.filter((e) => prog[e.id]?.solvedAt);
  let streak = 0;
  for (let i = daily.length - 1; i >= 0; i--) {
    const e = daily[i];
    if (prog[e.id]?.solvedAt) streak++;
    else if (e.date !== today) break; // today unsolved doesn't break yesterday's streak
  }
  const times = solved.map((e) => prog[e.id].elapsed).filter((t) => t > 0);
  return { solved: dated.filter((e) => prog[e.id]?.solvedAt).length, streak, best: times.length ? Math.min(...times) : null };
}

export const fmtTime = (ms) => {
  const s = Math.floor(ms / 1000);
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
