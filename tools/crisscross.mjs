// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Freeform "criss-cross" puzzles: every answer is a theme word, crossing on shared letters, with open space around them.
// Usage: node tools/crisscross.mjs --slug genshin-impact --title "Domain Clear" --words "MELT,BLOOM,..." [--extra "GENERIC,WORDS"] [--max 20] [--min 8] [--w 9] [--h 9] [--tries 3000]
// Appends one puzzle (style: freeform) to data/collections/<slug>.json. Then fill in its "clues" and run tools/build.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { slotsOf, mulberry32, hash } from './generate.mjs';

// Packs theme words inside maxW x maxH so every word gets plenty of letters from crossing words.
// Each try: grow greedily (most crossings first), prune leaf words that are barely crossed, then only add
// words that cross two or more. Best of `tries` by how much of each word is crossed (average, then weakest).
// extra: helper words (still on theme, but generic) used only where they help; at least 60% of answers stay main words.
// Returns { rows, answers, crossings, shared, avg, weakest } or null.
export function crisscross(main, { extra = [], maxW = 9, maxH = 9, max = 20, min = 8, tries = 3000, rng = Math.random } = {}) {
  const helper = new Set(extra.filter((w) => !main.includes(w)));
  const words = [...main, ...helper].filter((w) => w.length <= Math.max(maxW, maxH));
  const weight = (w) => (helper.has(w) ? 0.35 : 1);
  const seeds = words.filter((w) => !helper.has(w) && w.length >= 5 && w.length <= Math.min(maxW, maxH));
  const step = (dir) => (dir === 'across' ? [0, 1] : [1, 0]);
  let best = null;
  for (let t = 0; t < tries; t++) {
    const cells = new Map(); // "r,c" -> { ch, across, down }
    let placed = []; // { w, r, c, dir }
    let box = null;
    const at = (r, c) => cells.get(`${r},${c}`);
    const boxOf = () => [...cells.keys()].reduce((b, k) => { const [r, c] = k.split(',').map(Number); return grow(b, r, c, r, c); }, null);
    const cellsOf = (p) => { const [dr, dc] = step(p.dir); return [...p.w].map((_, i) => [p.r + dr * i, p.c + dc * i]); };
    const crossOf = (p) => cellsOf(p).filter(([r, c]) => { const x = at(r, c); return x.across && x.down; }).length;

    // Crossings made by putting w at (r, c) going dir, or -1 when it would clash, glue onto a neighbour or overflow the box.
    const fit = (w, r, c, dir) => {
      const [dr, dc] = step(dir), n = w.length;
      if (at(r - dr, c - dc) || at(r + dr * n, c + dc * n)) return -1;
      let cross = 0;
      for (let i = 0; i < n; i++) {
        const rr = r + dr * i, cc = c + dc * i, cell = at(rr, cc);
        if (cell) { if (cell.ch !== w[i] || cell[dir]) return -1; cross++; }
        else if (at(rr + dc, cc + dr) || at(rr - dc, cc - dr)) return -1;
      }
      const b = grow(box, r, c, r + dr * (n - 1), c + dc * (n - 1));
      return b.r1 - b.r0 < maxH && b.c1 - b.c0 < maxW ? cross : -1;
    };
    const put = (p) => {
      cellsOf(p).forEach(([r, c], i) => { const k = `${r},${c}`; cells.set(k, { ...(cells.get(k) ?? { ch: p.w[i] }), [p.dir]: true }); });
      placed.push(p);
    };
    const remove = (p) => {
      for (const [r, c] of cellsOf(p)) { const k = `${r},${c}`, x = cells.get(k); if (x.across && x.down) cells.set(k, { ...x, [p.dir]: false }); else cells.delete(k); }
      placed = placed.filter((q) => q !== p);
    };
    const growAll = (need) => {
      while (placed.length < max) {
        box = boxOf();
        const byLetter = new Map();
        for (const [k, x] of cells) byLetter.set(x.ch, [...(byLetter.get(x.ch) ?? []), k.split(',').map(Number)]);
        let pick = null;
        for (const w of words) {
          if (placed.some((p) => p.w === w)) continue;
          for (let i = 0; i < w.length; i++) for (const [r, c] of byLetter.get(w[i]) ?? []) for (const dir of ['across', 'down']) {
            const [dr, dc] = step(dir), r0 = r - dr * i, c0 = c - dc * i, cross = fit(w, r0, c0, dir);
            if (cross < need) continue;
            const growth = area(grow(box, r0, c0, r0 + dr * (w.length - 1), c0 + dc * (w.length - 1))) - area(box);
            // Crossings per letter matter most; a little noise so every try explores a different grid.
            const score = cross * 30 + (cross / w.length) * 40 + weight(w) * 25 - growth * 0.4 + rng() * 8;
            if (!pick || score > pick.score) pick = { w, r: r0, c: c0, dir, score };
          }
        }
        if (!pick) return;
        put(pick);
      }
    };

    put({ w: (seeds.length ? seeds : words)[Math.floor(rng() * (seeds.length || words.length))], r: 0, c: 0, dir: rng() < 0.5 ? 'across' : 'down' });
    growAll(1);
    for (let round = 0; round < 4; round++) {
      // A word crossed only once is a leaf: dropping it can't cut the grid in two, and frees room for better-crossed words.
      const leaves = placed.filter((p) => placed.length > 2 && crossOf(p) === 1 && 1 / p.w.length < 0.4);
      leaves.forEach((p) => crossOf(p) === 1 && placed.length > 2 && remove(p));
      growAll(2);
      if (!leaves.length) break;
    }
    if (placed.length < min || placed.filter((p) => helper.has(p.w)).length > placed.length * 0.4) continue;

    box = boxOf();
    const h = box.r1 - box.r0 + 1, wd = box.c1 - box.c0 + 1;
    const rows = Array.from({ length: h }, (_, r) => Array.from({ length: wd }, (_, c) => at(r + box.r0, c + box.c0)?.ch ?? '#').join(''));
    const answers = slotsOf(rows).map((s) => ({ dir: s.dir, answer: s.cells.map(([r, c]) => rows[r][c]).join('') }));
    if (answers.length !== placed.length || answers.some((a) => !placed.some((p) => p.w === a.answer))) continue; // never ship a stray word
    const cover = placed.map((p) => crossOf(p) / p.w.length);
    const avg = cover.reduce((a, b) => a + b) / cover.length, weakest = Math.min(...cover);
    const crossings = [...cells.values()].filter((x) => x.across && x.down).length;
    const score = avg * 1000 + weakest * 400 + placed.reduce((n, p) => n + weight(p.w), 0) * 25;
    if (!best || score > best.score) best = { rows, answers, score, crossings, shared: crossings / cells.size, avg, weakest };
  }
  return best;
}

const grow = (b, r0, c0, r1, c1) => b
  ? { r0: Math.min(b.r0, r0), c0: Math.min(b.c0, c0), r1: Math.max(b.r1, r1), c1: Math.max(b.c1, c1) }
  : { r0, c0, r1, c1 };
const area = (b) => (b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : undefined; };
  const slug = arg('slug'), title = arg('title');
  const words = [...new Set((arg('words') ?? '').toUpperCase().split(',').map((w) => w.trim()).filter(Boolean))];
  if (!slug || !title || words.length < 4) throw new Error('Need --slug, --title and at least 4 --words');
  const extra = (arg('extra') ?? '').toUpperCase().split(',').map((w) => w.trim()).filter(Boolean);
  if ([...words, ...extra].some((w) => !/^[A-Z]{3,}$/.test(w))) throw new Error('Words must be 3+ letters A-Z, no spaces or hyphens');
  const file = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'data/collections', `${slug}.json`);
  const col = JSON.parse(fs.readFileSync(file));
  const rng = mulberry32(hash(`${slug}:${col.puzzles.length}:${title}`));
  const best = crisscross(words, { extra, maxW: Number(arg('w') ?? 9), maxH: Number(arg('h') ?? 9), max: Number(arg('max') ?? 20), min: Number(arg('min') ?? 8), tries: Number(arg('tries') ?? 3000), rng });
  if (!best) throw new Error('No layout found');
  col.puzzles.push({ title, style: 'freeform', rows: best.rows, answers: best.answers, clues: {} });
  fs.writeFileSync(file, JSON.stringify(col, null, 1) + '\n');
  const left = words.filter((w) => !best.answers.some((a) => a.answer === w));
  console.log(`${title}: ${best.rows[0].length}x${best.rows.length}, ${best.answers.length} words, ${best.crossings} crossings, ${Math.round(best.avg * 100)}% of each word crossed on average (weakest ${Math.round(best.weakest * 100)}%)\n${best.rows.join('\n')}\nLeft out: ${left.join(', ') || 'none'}`);
}
