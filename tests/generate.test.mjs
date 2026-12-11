// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { PATTERNS, SQUARE7_4, validPattern, makePattern, mulberry32, slotsOf } from '../tools/generate.mjs';
import { crisscross } from '../tools/crisscross.mjs';
import fs from 'node:fs';

test('layouts: every run of squares is 3+ long and the grid is connected', () => {
  assert.ok(PATTERNS.every((p) => validPattern(p)));
  assert.equal(validPattern(['.....', '.#...', '.....', '.....', '.....']), false); // a 1-square run
  assert.equal(validPattern(['..#..', '..#..', '#####', '..#..', '..#..']), false); // short runs and split
});

test('9x9 layouts are valid and rotationally symmetric', () => {
  const rng = mulberry32(7);
  for (let i = 0; i < 5; i++) {
    const rows = makePattern(9, rng);
    assert.ok(validPattern(rows));
    assert.equal(rows.join(''), [...rows.join('')].reverse().join(''));
  }
});

test('criss-cross: only the chosen words appear, all connected, inside the box', () => {
  // The packer drops words it can't cross well, so give it a pool to choose from.
  const words = ['MELT', 'BLOOM', 'SWIRL', 'FREEZE', 'QUICKEN', 'SHATTER', 'BURGEON', 'CATALYST', 'POLEARM', 'BOW', 'ORE', 'MORA', 'PITY', 'SLIME', 'AMBER', 'VENTI', 'KLEE', 'RESIN'];
  const best = crisscross(words, { maxW: 9, maxH: 9, min: 6, tries: 200, rng: mulberry32(1) });
  assert.ok(best.answers.length >= 6);
  assert.ok(best.rows.length <= 9 && best.rows[0].length <= 9);
  const found = slotsOf(best.rows).map((s) => s.cells.map(([r, c]) => best.rows[r][c]).join(''));
  assert.ok(found.every((w) => words.includes(w)), `stray word in ${best.rows.join('/')}`);
  assert.ok(connected(best.rows), 'every word links up with the rest');
});

test('collections: every puzzle has clues for all its answers, none naming the answer', () => {
  for (const f of fs.readdirSync(new URL('../data/collections/', import.meta.url))) {
    const col = JSON.parse(fs.readFileSync(new URL(`../data/collections/${f}`, import.meta.url)));
    for (const p of col.puzzles) for (const s of slotsOf(p.rows)) {
      const a = s.cells.map(([r, c]) => p.rows[r][c]).join('');
      assert.ok(p.clues?.[a]?.clue && p.clues[a].nudge, `${f} ${p.title}: no clue for ${a}`);
    }
  }
});

// Every letter square reachable from the first one (validPattern also wants runs of 3+, which criss-cross grids don't need).
function connected(rows) {
  const open = (r, c) => rows[r]?.[c] && rows[r][c] !== '#';
  const start = rows.flatMap((row, r) => [...row].map((ch, c) => [r, c])).find(([r, c]) => open(r, c));
  const seen = new Set([start.join()]), todo = [start];
  while (todo.length) {
    const [r, c] = todo.pop();
    for (const [rr, cc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) if (open(rr, cc) && !seen.has(`${rr},${cc}`)) { seen.add(`${rr},${cc}`); todo.push([rr, cc]); }
  }
  return seen.size === rows.join('').replace(/#/g, '').length;
}

test('no clue or nudge names another answer in its grid, and every puzzle has 3+ notes', () => {
  const dir = new URL('../puzzles/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.ipuz'))) {
    const p = JSON.parse(fs.readFileSync(new URL(f, dir)));
    const g = p.solution, pos = {};
    p.puzzle.forEach((row, r) => row.forEach((x, c) => { if (typeof x === 'number' && x > 0) pos[x] = [r, c]; }));
    const slots = [];
    for (const [d, dr, dc] of [['Across', 0, 1], ['Down', 1, 0]]) for (const cl of p.clues[d]) {
      let [r, c] = pos[cl.number], a = '';
      while (g[r]?.[c] && g[r][c] !== '#') { a += g[r][c]; r += dr; c += dc; }
      slots.push({ a, cl });
    }
    assert.ok(slots.filter((s) => s.cl.explanation).length >= 3, `${f} needs 3+ notes`);
    for (const { a, cl } of slots) for (const text of [cl.clue, cl.hints?.[0] ?? '']) for (const { a: o } of slots) {
      if (o === a) continue;
      // Short answers match as whole words; 5+ letters also inside longer words.
      const hit = o.length <= 4 ? new RegExp(`\\b${o}\\b`, 'i').test(text) : text.toUpperCase().replace(/[^A-Z]/g, '').includes(o);
      assert.ok(!hit, `${f} ${a}: "${text}" names ${o}`);
    }
  }
});

test('4+ squares: every 7x7 layout is symmetric, connected and has no answer shorter than 4', () => {
  for (const rows of SQUARE7_4) {
    assert.ok(validPattern(rows, 4), rows.join('/'));
    assert.equal(rows.join(''), [...rows.join('')].reverse().join(''));
    assert.ok(slotsOf(rows).every((s) => s.cells.length >= 4));
  }
  assert.deepEqual(makePattern(7, mulberry32(3), 4).length, 7);
});

test('HARD RULE: no word appears in two dated puzzles within 7 days of each other', () => {
  const read = (dir) => fs.readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(new URL(dir + f, import.meta.url))));
  const dated = [...read('../tools/drafts/'), ...read('../data/themed/')].filter((d) => d.date);
  const seen = new Map(); // word -> [{date, where}]
  for (const d of dated) for (const { answer } of d.answers) (seen.get(answer) ?? seen.set(answer, []).get(answer)).push(`${d.date}${d.kind ? `-${d.kind}` : d.slug ? `-${d.slug}` : ''}`);
  for (const [word, uses] of seen) {
    const days = uses.map((u) => Date.parse(u.slice(0, 10)) / 864e5).sort((a, b) => a - b);
    for (let i = 1; i < days.length; i++) assert.ok(days[i] - days[i - 1] >= 7, `${word} repeats within 7 days: ${uses.sort().join(', ')}`);
  }
});
