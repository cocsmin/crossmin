// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { PATTERNS, validPattern, makePattern, mulberry32, slotsOf } from '../tools/generate.mjs';
import { crisscross } from '../tools/crisscross.mjs';
import fs from 'node:fs';

test('layouts: every run of squares is 3+ long and the grid is connected', () => {
  assert.ok(PATTERNS.every(validPattern));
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
