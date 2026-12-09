// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Turns tools/drafts/*.json grids + data/clues.txt into ipuz puzzle files the site loads.
// Usage: node tools/build.mjs   (fails loudly if any answer lacks a clue)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readClues } from './clues.mjs';
import { slotsOf } from './generate.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DRAFTS = path.join(ROOT, 'tools/drafts');
const THEMED = path.join(ROOT, 'data/themed');
const OUT = path.join(ROOT, 'puzzles');

export function toIpuz(draft, bank) {
  const { rows } = draft;
  const numbers = rows.map((r) => [...r].map((ch) => (ch === '#' ? '#' : 0)));
  const slots = slotsOf(rows);
  let n = 0;
  const numberAt = new Map();
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[0].length; c++) {
    if (slots.some((s) => s.cells[0][0] === r && s.cells[0][1] === c)) numberAt.set(`${r},${c}`, (numbers[r][c] = ++n));
  }
  const clues = { Across: [], Down: [] };
  const missing = [];
  for (const s of slots) {
    const answer = s.cells.map(([r, c]) => rows[r][c]).join('');
    const own = draft.clues?.[answer]; // themed puzzles can carry their own clue for an answer
    const entry = own ?? bank.get(answer);
    if (!entry) { missing.push(answer); continue; }
    for (const text of [entry.clue, entry.nudge]) {
      assert(!new RegExp(`\\b${answer}\\b`, 'i').test(text), `Clue for ${answer} gives the answer away: ${text}`);
    }
    const clue = { number: numberAt.get(`${s.cells[0][0]},${s.cells[0][1]}`), clue: entry.clue, hints: [entry.nudge] };
    if (entry.about) clue.explanation = entry.about;
    clues[s.dir === 'across' ? 'Across' : 'Down'].push(clue);
  }
  const puzzle = {
    version: 'http://ipuz.org/v2',
    kind: ['http://ipuz.org/crossword#1'],
    title: draft.title ?? 'The Daily Mini',
    author: 'Cosmin Secrier',
    publisher: 'Crossmin',
    copyright: '© 2026 Cosmin Secrier. All rights reserved.',
    date: draft.date,
    dimensions: { width: rows[0].length, height: rows.length },
    puzzle: numbers,
    solution: rows.map((r) => [...r]),
    clues,
  };
  if (draft.theme) puzzle['com.crossmin:theme'] = draft.theme;
  if (draft.featured) puzzle['com.crossmin:featured'] = draft.featured; // answer the solve constellation is named after
  return { puzzle, missing };
}

function main() {
  const bank = readClues();
  const drafts = [DRAFTS, THEMED]
    .filter((d) => fs.existsSync(d))
    .flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(d, f)))));
  fs.mkdirSync(OUT, { recursive: true });
  const index = [];
  const missing = new Set();
  for (const draft of drafts.sort((a, b) => a.date.localeCompare(b.date) || (a.theme ? 1 : -1))) {
    const { puzzle, missing: m } = toIpuz(draft, bank);
    m.forEach((w) => missing.add(w));
    if (m.length) continue;
    const id = draft.theme ? `${draft.date}-${draft.slug}` : draft.date;
    // Self-check: every numbered slot got exactly one clue.
    assert.equal(puzzle.clues.Across.length + puzzle.clues.Down.length, slotsOf(draft.rows).length);
    fs.writeFileSync(path.join(OUT, `${id}.ipuz`), JSON.stringify(puzzle) + '\n');
    // mask: block layout only (no letters), so the front page can draw thumbnails without loading every puzzle.
    index.push({ id, date: draft.date, title: puzzle.title, w: puzzle.dimensions.width, mask: draft.rows.join('').replace(/[A-Z]/g, '.'), ...(draft.theme && { theme: draft.theme }) });
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  console.log(`Built ${index.length} puzzles.`);
  if (missing.size) {
    console.error(`Missing clues for ${missing.size} answers:\n${[...missing].sort().join('\n')}`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
