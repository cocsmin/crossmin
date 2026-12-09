// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { PATTERNS, validPattern, makePattern, mulberry32 } from '../tools/generate.mjs';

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
