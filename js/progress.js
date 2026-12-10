// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// One puzzle's saved game: how it's checked, and which of two copies wins. Shared word for word by the app
// (js/store.js, js/sync.js) and the server (worker/index.js), so a phone and a laptop always agree.

const MAX_CELLS = 400; // bigger than any grid (11x11 = 121)
const MAX_MS = 30 * 864e5;

// A validated copy of a save, or null. Unknown fields are dropped, so nothing else can ride along.
export function cleanSave(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.entries) || p.entries.length > MAX_CELLS
    || !p.entries.every((e) => typeof e === 'string' && /^[A-Z]?$/.test(e))) return null;
  const n = p.entries.length;
  const flags = (a) => (Array.isArray(a) && a.length === n ? a.map(Boolean) : Array(n).fill(false));
  const num = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0);
  const h = p.hints && typeof p.hints === 'object' ? p.hints : {};
  return {
    entries: [...p.entries], revealed: flags(p.revealed), wrong: flags(p.wrong),
    nudged: Array.isArray(p.nudged) ? p.nudged.filter((i) => Number.isInteger(i) && i >= 0 && i < MAX_CELLS).slice(0, MAX_CELLS) : [],
    hints: { nudges: num(h.nudges, 1e5), letters: num(h.letters, 1e5), words: num(h.words, 1e5) },
    elapsed: num(p.elapsed, MAX_MS),
    solvedAt: Number.isFinite(p.solvedAt) && p.solvedAt > 0 ? p.solvedAt : null,
    updated: Number.isFinite(p.updated) && p.updated > 0 ? p.updated : 0,
  };
}

// Which copy to keep: a solve beats no solve, the first solve beats a later one, otherwise the newest wins.
export function better(a, b) {
  if (!a || !b) return a ?? b ?? null;
  if (!!a.solvedAt !== !!b.solvedAt) return a.solvedAt ? a : b;
  if (a.solvedAt) return a.solvedAt <= b.solvedAt ? a : b;
  return a.updated >= b.updated ? a : b;
}

export const sameSave = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

// What friends see of a solve: time in whole seconds (like the clock) and hints (nudges + revealed squares).
export const summary = (p) => (p?.solvedAt
  ? { secs: Math.max(1, Math.floor(p.elapsed / 1000)), hints: p.hints.nudges + p.revealed.filter(Boolean).length }
  : null);
