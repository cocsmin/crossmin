// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Turns tools/drafts/*.json grids + data/clues.txt into ipuz puzzle files the site loads.
// Usage: node tools/build.mjs   (fails loudly if any answer lacks a clue)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readClues } from './clues.mjs';
import { slotsOf } from './generate.mjs';
import { parsePuzzle } from '../js/game.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DRAFTS = path.join(ROOT, 'tools/drafts');
const THEMED = path.join(ROOT, 'data/themed');
const OUT = path.join(ROOT, 'puzzles');

// Typewriter quotes to typographic ones, so every clue and note reads as set type: "I" -> “I”, Luke's -> Luke’s.
export const typeset = (s) => (typeof s !== 'string' ? s : s
  .replace(/(^|[\s([{\u2014\u2013-])"/g, '$1\u201c').replace(/"/g, '\u201d')
  .replace(/(^|[\s([{\u2014\u2013-])'(?=\w)/g, '$1\u2018').replace(/'/g, '\u2019'));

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
    const clue = { number: numberAt.get(`${s.cells[0][0]},${s.cells[0][1]}`), clue: typeset(entry.clue), hints: [typeset(entry.nudge)] };
    if (entry.about) clue.explanation = typeset(entry.about);
    clues[s.dir === 'across' ? 'Across' : 'Down'].push(clue);
  }
  const puzzle = {
    version: 'http://ipuz.org/v2',
    kind: ['http://ipuz.org/crossword#1'],
    title: typeset(draft.title) ?? (draft.kind === 'stella' ? 'Stella' : 'The Daily'),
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
  if (draft.kind) puzzle['com.crossmin:kind'] = draft.kind; // stella: the bigger 9x9 daily
  return { puzzle, missing };
}

// The answer each constellation is named after. Frozen into the source file on first build, so adding notes later never renames one.
function featuredOf(draft, puzzle, id) {
  if (draft.featured) return draft.featured;
  const slots = parsePuzzle(puzzle, id).slots;
  return [...slots].sort((a, b) => (b.about ? 1 : 0) - (a.about ? 1 : 0) || b.cells.length - a.cells.length)[0].answer;
}

const save = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
// mask: block layout only (no letters), so lists can draw thumbnails without loading every puzzle.
const maskOf = (rows) => rows.join('').replace(/[A-Z]/g, '.');

function main() {
  const bank = readClues();
  const missing = new Set();
  // Builds one puzzle file. Returns the ipuz, or null when clues are missing.
  const emit = (draft, id, extra = {}) => {
    const { puzzle, missing: m } = toIpuz(draft, bank);
    m.forEach((w) => missing.add(w));
    if (m.length) return null;
    // Self-check: every numbered slot got exactly one clue.
    assert.equal(puzzle.clues.Across.length + puzzle.clues.Down.length, slotsOf(draft.rows).length);
    draft.featured = featuredOf(draft, puzzle, id);
    Object.assign(puzzle, { 'com.crossmin:featured': draft.featured }, extra);
    fs.writeFileSync(path.join(OUT, `${id}.ipuz`), JSON.stringify(puzzle) + '\n');
    return puzzle;
  };
  fs.mkdirSync(OUT, { recursive: true });

  // Dailies and dated themed specials: puzzles/index.json.
  const drafts = [DRAFTS, THEMED]
    .filter((d) => fs.existsSync(d))
    .flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => ({ file: path.join(d, f), data: JSON.parse(fs.readFileSync(path.join(d, f))) })));
  const index = [];
  const rank = (d) => (d.theme ? 2 : d.kind ? 1 : 0); // per day: the daily, then Stella, then any special
  for (const { file, data: draft } of drafts.sort((a, b) => a.data.date.localeCompare(b.data.date) || rank(a.data) - rank(b.data))) {
    const id = draft.theme ? `${draft.date}-${draft.slug}` : draft.kind ? `${draft.date}-${draft.kind}` : draft.date;
    const had = draft.featured;
    const puzzle = emit(draft, id, draft.style ? { 'com.crossmin:style': draft.style } : {});
    if (!puzzle) continue;
    if (!had) save(file, draft);
    index.push({ id, date: draft.date, title: puzzle.title, w: puzzle.dimensions.width, mask: maskOf(draft.rows), ...(draft.theme && { theme: draft.theme }), ...(draft.kind && { kind: draft.kind }), ...(draft.style && { style: draft.style }) });
  }
  save(path.join(OUT, 'index.json'), index);

  // Collections: undated series, any grid size. data/collections/<slug>.json -> puzzles/<slug>-<n>.ipuz + puzzles/collections.json.
  const collections = [];
  const colDir = path.join(ROOT, 'data/collections');
  for (const f of fs.existsSync(colDir) ? fs.readdirSync(colDir).filter((f) => f.endsWith('.json')).sort() : []) {
    const file = path.join(colDir, f), col = JSON.parse(fs.readFileSync(file));
    const before = JSON.stringify(col);
    const puzzles = [];
    col.puzzles.forEach((draft, k) => {
      const n = k + 1, id = `${col.slug}-${n}`;
      draft.title ??= `No. ${n}`;
      // style "freeform": a criss-cross grid where the squares between words are open space, not black squares.
      const puzzle = emit(draft, id, { 'com.crossmin:collection': { slug: col.slug, title: typeset(col.title), n }, ...(draft.style && { 'com.crossmin:style': draft.style }) });
      if (puzzle) puzzles.push({ id, n, title: typeset(draft.title), w: puzzle.dimensions.width, mask: maskOf(draft.rows), style: draft.style });
    });
    if (JSON.stringify(col) !== before) save(file, col);
    // category: the shelf on the Collections tab. subtitle: says plainly what a pun title is about. notice: trademark line.
    // skin: an optional look the series wears on its pages (see js/kawaii.js).
    // unlisted: playable by direct link but not shown in any folder (personal series without a rights holder's permission).
    if (puzzles.length) collections.push({ slug: col.slug, category: col.category, title: typeset(col.title), subtitle: typeset(col.subtitle), blurb: typeset(col.blurb), notice: typeset(col.notice), ...(col.skin && { skin: col.skin }), ...(col.unlisted && { unlisted: true }), puzzles });
  }
  save(path.join(OUT, 'collections.json'), collections);

  // Folders on the Collections tab: data/categories.json maps each series' category to one folder. Empty folders show a "coming later" note.
  const folders = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/categories.json')));
  for (const c of collections) assert.equal(folders.filter((f) => f.categories?.includes(c.category)).length, 1, `${c.slug}: category "${c.category}" must belong to exactly one folder in data/categories.json`);
  save(path.join(OUT, 'categories.json'), folders.map(({ categories = [], ...f }) => ({ ...f, series: collections.filter((c) => categories.includes(c.category) && !c.unlisted).map((c) => c.slug) })));

  console.log(`Built ${index.length} dated puzzles and ${collections.reduce((n, c) => n + c.puzzles.length, 0)} collection puzzles.`);
  if (missing.size) {
    console.error(`Missing clues for ${missing.size} answers:\n${[...missing].sort().join('\n')}`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
