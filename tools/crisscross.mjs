// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Freeform "criss-cross" puzzles: every answer is a theme word, crossing on shared letters, with open space around them.
// Usage: node tools/crisscross.mjs --slug genshin-impact --title "Domain Clear" --words "MELT,BLOOM,..." [--max 16] [--w 11] [--h 11] [--tries 3000]
// Appends one puzzle (style: freeform) to data/collections/<slug>.json. Then fill in its "clues" and run tools/build.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { slotsOf, mulberry32, hash } from './generate.mjs';

// Places as many words as fit inside maxW x maxH, each crossing at least one other. Returns { rows, answers } or null.
export function crisscross(words, { maxW = 11, maxH = 11, max = 16, tries = 3000, rng = Math.random } = {}) {
  let best = null;
  for (let t = 0; t < tries; t++) {
    const order = words.map((w) => ({ w, k: w.length + rng() * 4 })).sort((a, b) => b.k - a.k).map((x) => x.w);
    const cells = new Map(); // "r,c" -> { ch, across, down }
    const at = (r, c) => cells.get(`${r},${c}`);
    const placed = [];
    let box = null, crossings = 0;

    // Crossings made by putting w at (r, c) going dir, or -1 when it would clash, glue onto a neighbour or overflow the box.
    const fit = (w, r, c, dir) => {
      const [dr, dc] = dir === 'across' ? [0, 1] : [1, 0];
      const n = w.length;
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
    const put = (w, r, c, dir) => {
      const [dr, dc] = dir === 'across' ? [0, 1] : [1, 0];
      for (let i = 0; i < w.length; i++) {
        const k = `${r + dr * i},${c + dc * i}`;
        cells.set(k, { ...(cells.get(k) ?? { ch: w[i] }), [dir]: true });
      }
      box = grow(box, r, c, r + dr * (w.length - 1), c + dc * (w.length - 1));
      placed.push(w);
    };

    put(order[0], 0, 0, rng() < 0.5 ? 'across' : 'down');
    let progress = true;
    while (progress && placed.length < max) {
      progress = false;
      for (const w of order) {
        if (placed.includes(w) || placed.length >= max) continue;
        let pick = null;
        for (const [k, cell] of cells) {
          const [r, c] = k.split(',').map(Number);
          for (let i = 0; i < w.length; i++) {
            if (w[i] !== cell.ch) continue;
            for (const dir of ['across', 'down']) {
              if (cell[dir]) continue;
              const [dr, dc] = dir === 'across' ? [0, 1] : [1, 0];
              const r0 = r - dr * i, c0 = c - dc * i, cross = fit(w, r0, c0, dir);
              if (cross < 1) continue;
              const b = grow(box, r0, c0, r0 + dr * (w.length - 1), c0 + dc * (w.length - 1));
              const score = cross * 6 - ((b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1) - area(box)) * 0.3 + rng() * 3;
              if (!pick || score > pick.score) pick = { r: r0, c: c0, dir, cross, score };
            }
          }
        }
        if (pick) { put(w, pick.r, pick.c, pick.dir); crossings += pick.cross; progress = true; }
      }
    }

    const h = box.r1 - box.r0 + 1, wd = box.c1 - box.c0 + 1;
    const rows = Array.from({ length: h }, (_, r) => Array.from({ length: wd }, (_, c) => at(r + box.r0, c + box.c0)?.ch ?? '#').join(''));
    const answers = slotsOf(rows).map((s) => ({ dir: s.dir, answer: s.cells.map(([r, c]) => rows[r][c]).join('') }));
    if (answers.length !== placed.length || answers.some((a) => !placed.includes(a.answer))) continue; // never happens, but never ship a stray word
    // More words first, then more crossings (fewer squares you can only get from one clue), then a tighter box.
    const score = placed.length * 100 + crossings * 12 - h * wd * 0.4;
    if (!best || score > best.score) best = { rows, answers, score, crossings };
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
  if (words.some((w) => !/^[A-Z]{3,}$/.test(w))) throw new Error('Words must be 3+ letters A-Z, no spaces or hyphens');
  const file = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'data/collections', `${slug}.json`);
  const col = JSON.parse(fs.readFileSync(file));
  const rng = mulberry32(hash(`${slug}:${col.puzzles.length}:${title}`));
  const best = crisscross(words, { maxW: Number(arg('w') ?? 11), maxH: Number(arg('h') ?? 11), max: Number(arg('max') ?? 16), tries: Number(arg('tries') ?? 3000), rng });
  if (!best) throw new Error('No layout found');
  col.puzzles.push({ title, style: 'freeform', rows: best.rows, answers: best.answers, clues: {} });
  fs.writeFileSync(file, JSON.stringify(col, null, 1) + '\n');
  const left = words.filter((w) => !best.answers.some((a) => a.answer === w));
  console.log(`${title}: ${best.rows[0].length}x${best.rows.length}, ${best.answers.length} words, ${best.crossings} crossings\n${best.rows.join('\n')}\nLeft out: ${left.join(', ') || 'none'}`);
}
