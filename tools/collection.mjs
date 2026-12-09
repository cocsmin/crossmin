// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Adds themed puzzles of any size to a collection (an undated series you can play any time).
// Usage: node tools/collection.mjs --slug video-games --title "Video Games" --blurb "..." --size 9 --count 3 --words "MARIO,ZELDA,..."
// Appends to data/collections/<slug>.json. Then add clues (bank or per-puzzle "clues") and run tools/build.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWords, makeFiller, makePattern, slotsOf, entryInfo, mulberry32, hash } from './generate.mjs';
import { readClues } from './clues.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : undefined; };
const slug = arg('slug'), size = Number(arg('size') ?? 5), count = Number(arg('count') ?? 1);
const themeWords = new Set((arg('words') ?? '').toUpperCase().split(',').map((w) => w.trim()).filter((w) => w.length >= 3 && w.length <= size));
if (!slug || !themeWords.size) throw new Error('Need --slug and --words (and --title for a new collection)');

const file = path.join(ROOT, 'data/collections', `${slug}.json`);
const col = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : { slug, title: arg('title') ?? slug, blurb: arg('blurb') ?? '', puzzles: [] };

const byLen = await loadWords(size);
for (const w of themeWords) {
  const list = (byLen[w.length] ??= []);
  const e = list.find((x) => x.word === w);
  // Heavier than everyday words, so the filler often reaches for a theme answer (too heavy and ordinary words never get tried).
  if (e) e.weight = 600; else list.push({ word: w, form: w.toLowerCase(), kind: 'word', weight: 600 });
}
const fill = makeFiller(byLen);
const info = entryInfo(byLen);
const junk = (w) => !themeWords.has(w) && info.get(w).weight < Number(arg('strict') ?? 1);
// Words already in this collection are discouraged, so every puzzle feels fresh.
const used = new Map();
for (const p of col.puzzles) for (const a of p.answers) used.set(a.answer, (used.get(a.answer) ?? 0) + 1);

const rng = mulberry32(hash(`${slug}:${col.puzzles.length}`));
const pick = (a) => a[Math.floor(rng() * a.length)];
const plant = Number(arg('plant') ?? (size > 5 ? 3 : 2));
const maxShort = Number(arg('max-short') ?? (size > 5 ? 10 : 99));
for (let k = 0; k < count; k++) {
  let best = null;
  const tries = Number(arg('tries') ?? (size > 5 ? 150 : 3000));
  for (let attempt = 0; attempt < tries; attempt++) {
    // Few 3-letter slots: that's where abbreviations and crosswordese creep in.
    let layout = makePattern(size, rng);
    for (let n = 0; n < 200 && slotsOf(layout).filter((s) => s.cells.length === 3).length > maxShort; n++) layout = makePattern(size, rng);
    const dir = pick(['across', 'down']);
    const grid = layout.map((r) => [...r]);
    // Theme answers go in the longest parallel slots, so they never cross and they get the spotlight; fresh ones first.
    const seeds = [];
    for (const s of slotsOf(layout).filter((s) => s.dir === dir && s.cells.length >= 5).sort((a, b) => b.cells.length - a.cells.length || rng() - 0.5)) {
      if (seeds.length >= plant) break;
      const fits = [...themeWords].filter((w) => w.length === s.cells.length && !seeds.includes(w));
      const fresh = fits.filter((w) => !used.has(w));
      if (!fits.length) continue;
      const w = pick(fresh.length ? fresh : fits);
      s.cells.forEach(([r, c], i) => (grid[r][c] = w[i]));
      seeds.push(w);
    }
    if (seeds.length < Math.min(2, plant)) continue;
    const rows = fill(grid.map((r) => r.join('')), rng, used, { budget: size > 5 ? 30000 : 4000, seedWords: seeds });
    if (!rows) continue;
    const words = slotsOf(rows).map((s) => s.cells.map(([r, c]) => rows[r][c]).join(''));
    if (new Set(words).size !== words.length) continue;
    const themed = words.filter((w) => themeWords.has(w)).length;
    // Long theme answers count most; obscure fill and stray names cost.
    const themeLetters = words.filter((w) => themeWords.has(w)).reduce((n, w) => n + w.length, 0);
    const score = themeLetters / 2 - words.filter(junk).length * 4 - words.filter((w) => !themeWords.has(w) && info.get(w).kind === 'proper').length * 2;
    if (!best || score > best.score) best = { rows, words, score, themed };
  }
  if (!best) throw new Error(`No ${size}x${size} grid found. Try more --tries or more --words.`);
  const answers = slotsOf(best.rows).map((s) => ({ dir: s.dir, answer: s.cells.map(([r, c]) => best.rows[r][c]).join('') }));
  answers.forEach((a) => used.set(a.answer, (used.get(a.answer) ?? 0) + 1));
  col.puzzles.push({ rows: best.rows, answers, clues: {} });
  console.log(`No. ${col.puzzles.length}: ${best.rows.join(' ')}\n  theme (${best.themed}): ${best.words.filter((w) => themeWords.has(w)).join(', ')}`);
}

fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(col, null, 1) + '\n');
const bank = readClues();
const needed = [...new Set(col.puzzles.flatMap((p) => p.answers.map((a) => a.answer).filter((w) => !bank.has(w) && !p.clues?.[w])))].sort();
console.log(`\n${needed.length} answers need clues:\n${needed.map((w) => `${w} (${info.get(w)?.form ?? '?'})`).join('\n')}`);
