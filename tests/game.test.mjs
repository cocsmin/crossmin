// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parsePuzzle, Game } from '../js/game.js';

// A frozen 5x5 (the first daily ever printed), so these tests don't change when the dailies do.
const ipuz = JSON.parse(fs.readFileSync(new URL('./fixtures/mini-5x5.ipuz', import.meta.url)));
const p = parsePuzzle(ipuz, '2026-12-01');
// ##YUM / #GOBI / CRUEL / PURR# / ABS##
const at = (r, c) => r * 5 + c;

test('finds slots, numbers and clues', () => {
  assert.equal(p.slots.length, 10);
  const gobi = p.slots.find((s) => s.answer === 'GOBI');
  assert.deepEqual([gobi.dir, gobi.num, gobi.clue], ['across', 4, 'Mongolian desert']);
  assert.match(gobi.about, /dinosaur/);
  assert.ok(p.slots.every((s) => s.clue && s.nudge));
});

test('typing fills a word then jumps to the next empty clue', () => {
  const g = new Game(p);
  assert.equal(g.cell, at(0, 2));
  for (const ch of 'YUM') g.type(ch);
  assert.equal(g.slot.answer, 'GOBI');
  assert.equal(g.cell, at(1, 1));
});

test('skips filled squares and wraps inside the word', () => {
  const g = new Game(p);
  g.select(at(1, 2)); // O of GOBI
  g.type('O'); g.type('B'); g.type('I');
  assert.equal(g.cell, at(1, 1)); // wrapped back to the empty G
});

test('backspace clears, then walks back', () => {
  const g = new Game(p);
  g.type('Y'); g.type('U');
  g.backspace(); // current cell (M) is empty: step back and clear U
  assert.equal(g.entries[at(0, 3)], '');
  assert.equal(g.cell, at(0, 3));
});

test('tapping the selected square switches direction', () => {
  const g = new Game(p);
  g.select(at(2, 2));
  assert.equal(g.dir, 'across');
  g.select(at(2, 2));
  assert.equal(g.dir, 'down');
});

test('hint ladder: nudge, letter, word; solving locks the grid', () => {
  const g = new Game(p);
  g.selectSlot(p.slots.findIndex((s) => s.answer === 'GOBI'));
  g.nudge(); g.nudge();
  assert.equal(g.hints.nudges, 1);
  g.revealLetter();
  assert.equal(g.entries[at(1, 1)], 'G');
  g.revealWord();
  assert.deepEqual([g.hints.letters, g.hints.words], [1, 1]);
  assert.equal(g.reveal('puzzle') > 0, true);
  assert.ok(g.solved);
  g.type('X');
  assert.notEqual(g.entries[g.cell], 'X');
});

test('check marks only wrong letters; state survives a save', () => {
  const g = new Game(p);
  g.type('Y'); g.type('A');
  g.check('word');
  assert.deepEqual([g.wrong[at(0, 2)], g.wrong[at(0, 3)]], [false, true]);
  const again = new Game(p, JSON.parse(JSON.stringify(g)));
  assert.equal(again.entries[at(0, 3)], 'A');
  assert.equal(again.wrong[at(0, 3)], true);
});

test('progress saved for a different grid is ignored, not crashed on', () => {
  const g = new Game(p, { entries: ['A', 'B'], elapsed: 5000 });
  assert.equal(g.entries.length, 25);
  assert.equal(g.elapsed, 0);
});

test('every puzzle has a frozen star answer and at least three notes', () => {
  const dir = new URL('../puzzles/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.ipuz'))) {
    const q = parsePuzzle(JSON.parse(fs.readFileSync(new URL(f, dir))), f);
    assert.ok(q.slots.some((s) => s.answer === q.featured), `${f} featured answer`);
    assert.ok(q.slots.filter((s) => s.about).length >= 3, `${f} notes`);
  }
});

test('a corrupted save is cleaned up or ignored, never trusted', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  const { loadProgress } = await import('../js/store.js');
  mem.set('crossmin:p:a', '"just a string"');
  mem.set('crossmin:p:b', JSON.stringify({ entries: 'ABC', solvedAt: 'yes' }));
  mem.set('crossmin:p:c', JSON.stringify({ entries: ['A', '', 'B'], solvedAt: 5, elapsed: -100, hints: null, revealed: [1] }));
  mem.set('crossmin:p:d', '{broken');
  assert.equal(loadProgress('a'), null);
  assert.equal(loadProgress('b'), null);
  assert.equal(loadProgress('d'), null);
  const c = loadProgress('c');
  assert.deepEqual([c.elapsed, c.solvedAt, c.revealed, c.hints.letters], [0, 5, [false, false, false], 0]);
});
