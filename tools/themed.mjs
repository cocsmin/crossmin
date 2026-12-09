// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Fills a themed mini: same filler as the dailies, but theme words weigh far more,
// and the grid with the most theme answers wins.
// Usage: node tools/themed.mjs --slug coffee --title "Coffee Break" --theme "Coffee" --date 2026-12-09 --words "LATTE,MOCHA,..."
// Writes data/themed/<slug>.json. Add per-puzzle clues under "clues" in that file, then run tools/build.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWords, makeFiller, slotsOf, entryInfo, PATTERNS, mulberry32, hash } from './generate.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : undefined; };
const [slug, title, theme, date] = ['slug', 'title', 'theme', 'date'].map(arg);
const themeWords = new Set(arg('words').toUpperCase().split(',').map((w) => w.trim()).filter((w) => w.length >= 3 && w.length <= 5));
if (!slug || !title || !date || !themeWords.size) throw new Error('Need --slug --title --date --words');

const byLen = await loadWords(5);
for (const w of themeWords) {
  const list = (byLen[w.length] ??= []);
  const e = list.find((x) => x.word === w);
  if (e) e.weight = Math.max(e.weight, 50) * 4; else list.push({ word: w, form: w.toLowerCase(), kind: 'word', weight: 200 });
}
const fill = makeFiller(byLen);
const info = entryInfo(byLen);
// Obscure fill (rare words, odd names) costs more than a theme answer earns.
const junk = (w) => !themeWords.has(w) && info.get(w).weight < Number(arg('strict') ?? 1);
const rng = mulberry32(hash(slug));
const pick = (a) => a[Math.floor(rng() * a.length)];
let best = null;
// Plant two theme answers in parallel slots (they never cross), fill the rest normally, keep the cleanest grid.
for (let attempt = 0, tries = Number(arg("tries") ?? 3000); attempt < tries; attempt++) {
  const layout = pick(PATTERNS);
  const dir = pick(['across', 'down']);
  const slots = slotsOf(layout).filter((s) => s.dir === dir);
  const grid = layout.map((r) => [...r]);
  const seeds = [];
  for (const s of [...slots].sort(() => rng() - 0.5).slice(0, 2)) {
    const fits = [...themeWords].filter((w) => w.length === s.cells.length && !seeds.includes(w));
    if (!fits.length) continue;
    const w = pick(fits);
    s.cells.forEach(([r, c], k) => (grid[r][c] = w[k]));
    seeds.push(w);
  }
  if (seeds.length < 2) continue;
  const rows = fill(grid.map((r) => r.join('')), rng, new Map(), { budget: 4000, seedWords: seeds });
  if (!rows) continue;
  const words = slotsOf(rows).map((s) => s.cells.map(([r, c]) => rows[r][c]).join(''));
  if (new Set(words).size !== words.length) continue;
  const themed = words.filter((w) => themeWords.has(w)).length;
  const score = themed * 3 - words.filter(junk).length * 4 - words.filter((w) => info.get(w).kind === 'proper').length * 2;
  if (!best || score > best.score) best = { rows, words, score, themed };
}
if (!best) throw new Error('No grid found');
const out = path.join(ROOT, 'data/themed', `${slug}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
const answers = slotsOf(best.rows).map((s) => ({ dir: s.dir, answer: s.cells.map(([r, c]) => best.rows[r][c]).join('') }));
fs.writeFileSync(out, JSON.stringify({ date, slug, title, theme: theme ?? title, rows: best.rows, answers, clues: {} }, null, 1) + '\n');
console.log(`${slug}: ${best.rows.join(' ')}\ntheme answers (${best.themed}, score ${best.score}): ${best.words.filter((w) => themeWords.has(w)).join(', ')}\nall: ${best.words.join(', ')}`);
