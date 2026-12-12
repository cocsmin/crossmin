// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Fills daily crossword grids from the Spread the Wordlist dictionary.
// Usage: node tools/generate.mjs --from 2026-12-01 --count 31 [--size 7] [--kind stella --size 9] [--min-len 4] [--rev 2] [--bank-weight 2]
// HARD RULE (owner, 10 Dec 2026): no word may appear in a dated puzzle (daily, Stella or themed special) within 7 days
// of another dated puzzle that has it, before or after. Blocked words can't be placed or formed by crossings.
// --rev: stamp on regenerated grids so old saved progress never lands on a new grid (see js/progress.js).
// --min-len: shortest answer allowed. 7x7 dailies default to 4 (no 3-letter answers, which were too easy to guess).
// Writes tools/drafts/<date>[-<kind>].json (solution grids only) and prints answers that still need clues.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readClues } from './clues.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CACHE = path.join(ROOT, 'tools/cache');
const DRAFTS = path.join(ROOT, 'tools/drafts');
const STWL = 'https://www.spreadthewordlist.com/downloads/';
// Everyday-English word frequencies (OpenSubtitles), used only to prefer common words. Never committed.
const FREQ = 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : dflt;
};

async function download(base, file) {
  const dest = path.join(CACHE, file);
  if (fs.existsSync(dest)) return fs.readFileSync(dest, 'utf8');
  fs.mkdirSync(CACHE, { recursive: true });
  const res = await fetch(base + file);
  if (!res.ok) throw new Error(`Download failed: ${file} (${res.status})`);
  const text = await res.text();
  fs.writeFileSync(dest, text);
  return text;
}

// Function words that make a multi-word entry a "partial" (e.g. NEWTO = "new to"): weak fill, skipped.
const PARTIAL = new Set('i my we you a an the to of in on at by for so as or and is it me us up be am are was no not too'.split(' '));
// Allowed in the list but not what anyone wants in a friendly mini.
// Second line: legal but joyless fill found while reviewing generated grids.
const BLOCK = new Set(['ANAL', 'ANUS', 'ARSE', 'ASS', 'ASSES', 'BOOBS', 'BUTT', 'CRAP', 'DAMN', 'NAZI', 'NAZIS', 'NEGRA', 'PENIS', 'PORN', 'RAPE', 'SEXY', 'SLUT', 'TITS', 'TURDS', 'ISIS', 'KKK',
  'HEE', 'HON', 'LES', 'NAE', 'NAW', 'EEP', 'ELS', 'OPS', 'ACIDTAB', 'EMEET', 'METH', 'BONG', 'GHB', 'LSD', 'COKE', 'HIGHON', 'STONED',
  'ACESPEC', 'ADUNITS', 'EGOSURF', 'EMSPACE', 'EROTICA', 'HEHHEHS', 'NERDRAP', 'SPOTADS', 'STEPUPS', 'THA', 'UHH', 'EELPIES', 'EELROLL', 'SHEGOAT', 'YOTEAMO', 'JOINNOW', 'PEE', 'GEISHAS', 'TOETAGS', 'ATELATE', 'KEPTMEN', 'LIETEST', 'MOREPAY', 'RYEBEER', 'RYESEED', 'XYPLANE', 'EROGENOUS', 'GOESSOLAR', 'OCEANTIDE', 'OLDPERSON', 'ONEHITTER', 'SHEDATEAR', 'ARTPOSTER', 'TEAMGAMES', 'ACTEDMAD', 'WERESET', 'HARDAGREE', 'ADSLOGANS', 'ATEALONE', 'NARROWGAP', 'USAGENOTE', 'DOESSHOTS', 'STEEPHILL', 'FLEWAKITE', 'LABORSONG', 'WAVYARROW', 'BWANA', 'WOAH', 'OPERAFANS', 'MAINENTRY', 'RURALAREA', 'CENSORBAR',
  'ARFED', 'HIALL', 'OCTAD', 'SACRA', 'XAXES', 'LDOPA', 'SDSU', 'HSU', 'SSR', 'ATS', 'AAVE', 'GSA', 'LYES', 'XES', 'NANAS', 'IOTAS', 'LIRAS', 'ERM', 'SLO', 'MDT', 'TSO', 'LOA', 'DIS', 'XEM', 'SEX', 'YEE', 'TEM', 'OKING', 'MES', 'ELL', 'SKAI']);

export async function loadWords(maxLen) {
  const dict = (await download(STWL, 'spreadthewordlist_caps.dict')).trim().split('\n');
  const forms = (await download(STWL, 'spreadthewordlist_forms.dict')).trim().split('\n');
  if (dict.length !== forms.length) throw new Error('Word list files are out of sync');
  const rank = new Map((await download(FREQ, 'en_50k.txt')).trim().split('\n').map((l, i) => [l.split(' ')[0].toUpperCase(), i]));
  // Common words win: top 10k of everyday English counts fully, rarer words fade, unknown words are a last resort.
  const common = (w) => { const r = rank.get(w); return r === undefined ? 0 : r < 10000 ? 1 : r < 25000 ? 0.5 : 0.2; };
  const byLen = {};
  for (let i = 0; i < dict.length; i++) {
    const [word, s] = dict[i].split(';');
    const form = forms[i].slice(0, forms[i].lastIndexOf(';'));
    const score = Number(s);
    if (score < 50 || word.length < 3 || word.length > maxLen || !/^[A-Z]+$/.test(word) || BLOCK.has(word)) continue;
    // Letters, spaces, hyphens only; no possessives or plural names (ELSAS, KFCS).
    if (!/^[A-Za-z -]+$/.test(form) || /[A-Z]s$/.test(form) || /^-|-$/.test(form)) continue;
    const tokens = form.toLowerCase().split(/[ -]/);
    if (tokens.length > 1 && (PARTIAL.has(tokens[0]) || PARTIAL.has(tokens.at(-1)))) continue;
    const kind = /^[a-z]+$/.test(form) ? 'word' : /^[a-z -]+$/.test(form) ? 'phrase' : 'proper';
    const base = kind === 'word' ? 10 * common(word) || 0.1 : kind === 'phrase' ? 3 : 2 * common(word) || 0.05;
    // Squared so everyday words clearly beat crossword-only fill (ALEE, ODIST).
    const weight = (base * (score === 55 ? 1 : 0.5)) ** 2;
    (byLen[word.length] ??= []).push({ word, form, kind, weight });
  }
  return byLen;
}

// Black-square layouts for a 5x5 mini, all rotationally symmetric.
export const PATTERNS = [
  ['#....', '.....', '.....', '.....', '....#'],
  ['....#', '.....', '.....', '.....', '#....'],
  ['##...', '#....', '.....', '....#', '...##'],
  ['...##', '....#', '.....', '#....', '##...'],
  ['#...#', '.....', '.....', '.....', '#...#'],
  ['#....', '#....', '.....', '....#', '....#'],
  ['....#', '....#', '.....', '#....', '#....'],
];

// 7x7 squares with no 3-letter answers (every word 4 to 7 letters), rotationally symmetric. Out of the 39 such layouts,
// these filled 5 or 6 times in 6 with everyday words (checked 2026-12-10); the open ones in between rarely fill.
export const SQUARE7_4 = [
  ['###....', '##.....', '##.....', '.......', '.....##', '.....##', '....###'],
  ['....###', '....###', '......#', '.......', '#......', '###....', '###....'],
  ['###....', '###....', '#......', '.......', '......#', '....###', '....###'],
  ['....###', '....###', '.....##', '.......', '##.....', '###....', '###....'],
  ['###....', '###....', '##.....', '.......', '.....##', '....###', '....###'],
  ['###....', '##.....', '#......', '.......', '......#', '.....##', '....###'],
  ['....###', '.....##', '.....##', '.......', '##.....', '##.....', '###....'],
];

// Every run of open squares is at least minLen long (3 by default, so every square is checked both ways) and all open squares connect.
const hasShort = (lines, minLen) => lines.some((line) => line.split('#').some((run) => run.length > 0 && run.length < minLen));
export function validPattern(rows, minLen = 3) {
  const h = rows.length, w = rows[0].length;
  const cols = Array.from({ length: w }, (_, c) => rows.map((r) => r[c]).join(''));
  if (hasShort([...rows, ...cols], minLen)) return false;
  const open = rows.join('').split('').flatMap((ch, i) => (ch === '#' ? [] : [i]));
  const seen = new Set([open[0]]), stack = [open[0]];
  while (stack.length) {
    const i = stack.pop(), r = Math.floor(i / w), c = i % w;
    for (const [rr, cc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
      const j = rr * w + cc;
      if (rr >= 0 && cc >= 0 && rr < h && cc < w && rows[rr][cc] !== '#' && !seen.has(j)) { seen.add(j); stack.push(j); }
    }
  }
  return seen.size === open.length;
}

// A rotationally symmetric block layout of any size. 5x5 picks from the hand-made PATTERNS.
// Blocks go in one symmetric pair at a time, and a pair stays only if no run shorter than minLen appears.
// minLen 4 (no 3-letter answers) fills best as corner staircases, which need a few more blocks.
export function makePattern(size, rng, minLen = 3) {
  if (size === 5 && minLen === 3) return PATTERNS[Math.floor(rng() * PATTERNS.length)];
  if (size === 7 && minLen >= 4) return SQUARE7_4[Math.floor(rng() * SQUARE7_4.length)];
  const shortRun = (g) => hasShort([...g.map((r) => r.join('')), ...g.map((_, c) => g.map((r) => r[c]).join(''))], minLen);
  const [lo, spread] = minLen >= 4 ? [0.2, 0.08] : [0.17, 0.06];
  for (let tries = 0; tries < 5000; tries++) {
    const g = Array.from({ length: size }, () => Array(size).fill('.'));
    const target = Math.round(size * size * (lo + rng() * spread));
    const half = Array.from({ length: Math.ceil((size * size) / 2) }, (_, i) => i).sort(() => rng() - 0.5);
    let blocks = 0;
    for (const i of half) {
      if (blocks >= target) break;
      const r = Math.floor(i / size), c = i % size, rr = size - 1 - r, cc = size - 1 - c;
      g[r][c] = g[rr][cc] = '#';
      if (shortRun(g)) { g[r][c] = g[rr][cc] = '.'; continue; }
      blocks += r === rr && c === cc ? 1 : 2;
    }
    const rows = g.map((r) => r.join(''));
    if (blocks >= target - 2 && validPattern(rows, minLen)) return rows;
  }
  throw new Error(`No valid ${size}x${size} layout found`);
}

export function slotsOf(rows) {
  const h = rows.length, w = rows[0].length, slots = [];
  for (const dir of ['across', 'down']) {
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const open = (rr, cc) => rr >= 0 && cc >= 0 && rr < h && cc < w && rows[rr][cc] !== '#';
      const [dr, dc] = dir === 'across' ? [0, 1] : [1, 0];
      if (!open(r, c) || open(r - dr, c - dc)) continue;
      const cells = [];
      for (let rr = r, cc = c; open(rr, cc); rr += dr, cc += dc) cells.push([rr, cc]);
      if (cells.length > 1) slots.push({ dir, cells });
    }
  }
  return slots;
}

export function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (s) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);

export function makeFiller(byLen) {
  const memo = new Map();
  const candidates = (pattern) => {
    let list = memo.get(pattern);
    if (!list) {
      list = (byLen[pattern.length] ?? []).filter((e) => [...pattern].every((ch, i) => ch === '.' || e.word[i] === ch));
      memo.set(pattern, list);
    }
    return list;
  };

  // Backtracking fill with most-constrained-slot-first; returns rows or null when the node budget runs out.
  return function fill(layout, rng, used, { budget = 20000, seedWords = [], blocked = new Set() } = {}) {
    const grid = layout.map((r) => [...r]);
    const slots = slotsOf(layout);
    const placed = new Set(seedWords);
    const patternOf = (s) => s.cells.map(([r, c]) => grid[r][c]).join('');
    let nodes = 0;
    const solve = () => {
      if (++nodes > budget) return false;
      let best = null, bestList = null;
      for (const s of slots) {
        const p = patternOf(s);
        // A slot completed by its crossings must still spell a real entry.
        if (!p.includes('.')) { if (candidates(p).length === 0 || blocked.has(p)) return false; continue; }
        const list = candidates(p).filter((e) => !placed.has(e.word) && !blocked.has(e.word));
        if (!bestList || list.length < bestList.length) { best = s; bestList = list; }
        if (list.length === 0) return false;
      }
      if (!best) return true;
      // Weighted random order (Efraimidis-Spirakis); words used in earlier puzzles are discouraged.
      const ordered = bestList
        .map((e) => ({ e, k: Math.pow(rng(), 1 / (e.weight / (1 + 6 * (used.get(e.word) ?? 0)))) }))
        .sort((a, b) => b.k - a.k)
        .slice(0, 40);
      const before = best.cells.map(([r, c]) => grid[r][c]);
      for (const { e } of ordered) {
        best.cells.forEach(([r, c], i) => (grid[r][c] = e.word[i]));
        placed.add(e.word);
        if (solve()) return true;
        placed.delete(e.word);
        best.cells.forEach(([r, c], i) => (grid[r][c] = before[i]));
      }
      return false;
    };
    return solve() ? grid.map((r) => r.join('')) : null;
  };
}

export function entryInfo(byLen) {
  const info = new Map();
  for (const list of Object.values(byLen)) for (const e of list) info.set(e.word, e);
  return info;
}

async function main() {
  const from = arg('from', new Date().toISOString().slice(0, 10));
  const count = Number(arg('count', 30));
  const size = Number(arg('size', 7)), kind = arg('kind');
  const minLen = Number(arg('min-len', size === 7 ? 4 : 3));
  const byLen = await loadWords(size);
  // Words that already have a clue count double: friendlier fill we know works, and fewer new clues to write.
  const bank = readClues();
  const bankWeight = Number(arg('bank-weight', 2)), rev = Number(arg('rev', 0));
  for (const list of Object.values(byLen)) for (const e of list) if (bank.has(e.word)) e.weight *= bankWeight;
  // Bigger grids: everyday words and phrases only (drops rare names, abbreviations and crossword-only fill).
  // Three-letter answers must be really common words: that's where crossword-only fill hides.
  if (size > 5) for (const l in byLen) byLen[l] = byLen[l].filter((e) => e.weight >= (l === '3' ? Number(arg('min3', 49)) : Number(arg('min-weight', 4))));
  // --fresh-min W: words without a clue yet are allowed only if they're very common (weight >= W), so a regenerated
  // month reuses the clue bank and needs few new clues. Without it, any word passing the filters above is allowed.
  const freshMin = Number(arg('fresh-min', 0));
  if (freshMin) for (const l in byLen) byLen[l] = byLen[l].filter((e) => bank.has(e.word) || e.weight >= freshMin);
  const info = entryInfo(byLen);
  const fill = makeFiller(byLen);
  fs.mkdirSync(DRAFTS, { recursive: true });

  // Count words already used by existing drafts so new puzzles favour fresh ones.
  const used = new Map();
  for (const f of fs.readdirSync(DRAFTS).filter((f) => f.endsWith('.json'))) {
    for (const s of JSON.parse(fs.readFileSync(path.join(DRAFTS, f))).answers) used.set(s.answer, (used.get(s.answer) ?? 0) + 1);
  }

  // Every dated grid's words, for the 7-day rule: drafts on disk plus the themed specials.
  const dated = [...fs.readdirSync(DRAFTS).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(DRAFTS, f)))),
    ...fs.readdirSync(path.join(ROOT, 'data/themed')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/themed', f))))];
  const WINDOW = 7;
  const blockedOn = (date) => new Set(dated.filter((d) => Math.abs(Date.parse(d.date) - Date.parse(date)) / 864e5 < WINDOW).flatMap((d) => d.answers.map((a) => a.answer)));

  const day = new Date(`${from}T12:00:00Z`);
  for (let n = 0; n < count; n++, day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    const file = path.join(DRAFTS, `${date}${kind ? `-${kind}` : ''}.json`);
    if (fs.existsSync(file)) continue;
    const rng = mulberry32(hash(date + (kind ?? '')));
    const maxProper = size <= 5 ? 2 : size <= 7 ? 3 : 5;
    // Several good fills per day; keep the one made of the most everyday words.
    const blocked = blockedOn(date);
    let rows = null, bestScore = -Infinity;
    // --seconds N: give up on this date after N seconds (keeping the best fill so far), so a too-tight day fails fast.
    const secs = Number(arg('seconds', 0)), deadline = secs ? Date.now() + secs * 1000 : Infinity;
    for (let attempt = 0, found = 0; found < (size <= 5 ? 1 : size <= 7 ? 8 : 4) && attempt < 400 && Date.now() < deadline; attempt++) {
      const layout = size === 5 ? PATTERNS[Math.floor(rng() * PATTERNS.length)] : makePattern(size, rng, minLen);
      const got = fill(layout, rng, used, { budget: size <= 7 ? 20000 : 60000, blocked });
      if (!got) continue;
      const words = slotsOf(got).map((s) => s.cells.map(([r, c]) => got[r][c]).join(''));
      // Friendly fill: no repeated answers, only a few names/abbreviations.
      // --min3 below 49 lets in rarer 3-letter words, but never more than 2 in one grid.
      if (words.filter((w) => w.length === 3 && info.get(w).weight < 49).length > 2) continue;
      if (new Set(words).size !== words.length || words.filter((w) => info.get(w).kind === 'proper').length > maxProper) continue;
      found++;
      const score = words.reduce((n, w) => n + Math.min(Math.sqrt(info.get(w).weight), 10), 0) / words.length;
      if (score > bestScore) { rows = got; bestScore = score; }
    }
    if (!rows) throw new Error(`Could not fill a grid for ${date}`);
    const answers = slotsOf(rows).map((s) => ({ dir: s.dir, answer: s.cells.map(([r, c]) => rows[r][c]).join('') }));
    answers.forEach((a) => used.set(a.answer, (used.get(a.answer) ?? 0) + 1));
    const draft = { date, ...(kind && { kind }), ...(rev && { rev }), rows, answers };
    dated.push(draft);
    fs.writeFileSync(file, JSON.stringify(draft, null, 1) + '\n');
    console.log(date, rows.join(' '));
  }

  const clues = readClues();
  const missing = [...used.keys()].filter((w) => !clues.has(w)).sort();
  console.log(`\n${missing.length} answers need clues:`);
  console.log(missing.map((w) => `${w} (${info.get(w)?.form ?? '?'})`).join('\n'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
