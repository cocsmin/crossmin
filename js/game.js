// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Puzzle model and solving rules. No DOM here, so it can be tested in Node.

export function parsePuzzle(ipuz, id) {
  const { width: w, height: h } = ipuz.dimensions;
  const sol = ipuz.solution.flat().map((ch) => (ch === '#' || ch === null ? null : String(ch).toUpperCase()));
  const numbers = ipuz.puzzle.flat().map((n) => (typeof n === 'number' && n > 0 ? n : typeof n === 'object' && n?.cell ? n.cell : 0));
  const clueText = (dir, num) => {
    const list = ipuz.clues[dir === 'across' ? 'Across' : 'Down'] ?? [];
    const c = list.find((x) => (Array.isArray(x) ? x[0] : x.number) == num);
    return Array.isArray(c) ? { clue: c[1] } : c ?? { clue: '' };
  };
  const slots = [];
  const cellSlots = sol.map(() => ({}));
  for (const dir of ['across', 'down']) {
    const [dr, dc] = dir === 'across' ? [0, 1] : [1, 0];
    const open = (r, c) => r < h && c < w && r >= 0 && c >= 0 && sol[r * w + c] !== null;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      if (!open(r, c) || open(r - dr, c - dc) || !open(r + dr, c + dc)) continue;
      const cells = [];
      for (let rr = r, cc = c; open(rr, cc); rr += dr, cc += dc) cells.push(rr * w + cc);
      const num = numbers[cells[0]];
      const info = clueText(dir, num);
      const slot = { index: slots.length, dir, num, cells, answer: cells.map((i) => sol[i]).join(''),
        clue: info.clue, nudge: info.hints?.[0] ?? '', about: info.explanation ?? '' };
      cells.forEach((i) => (cellSlots[i][dir] = slot.index));
      slots.push(slot);
    }
  }
  return { id, w, h, sol, numbers, slots, cellSlots, title: ipuz.title, date: ipuz.date, theme: ipuz['com.crossmin:theme'], kind: ipuz['com.crossmin:kind'] ?? null, featured: ipuz['com.crossmin:featured'], collection: ipuz['com.crossmin:collection'] ?? null, style: ipuz['com.crossmin:style'] ?? null };
}

export class Game {
  constructor(puzzle, saved = {}) {
    this.p = puzzle;
    const n = puzzle.sol.length;
    if (saved.entries?.length !== n) saved = {}; // progress saved for a different grid: start fresh
    this.entries = saved.entries ?? Array(n).fill('');
    this.revealed = saved.revealed ?? Array(n).fill(false);
    this.wrong = saved.wrong ?? Array(n).fill(false);
    this.nudged = saved.nudged ?? [];
    this.hints = saved.hints ?? { nudges: 0, letters: 0, words: 0 };
    this.elapsed = saved.elapsed ?? 0;
    this.solvedAt = saved.solvedAt ?? null;
    this.dir = puzzle.slots[0].dir;
    this.cell = puzzle.slots[0].cells[0];
    this.skipFilled = true;
  }

  toJSON() {
    const { entries, revealed, wrong, nudged, hints, elapsed, solvedAt } = this;
    return { entries, revealed, wrong, nudged, hints, elapsed, solvedAt };
  }

  get slot() { return this.p.slots[this.p.cellSlots[this.cell][this.dir]]; }
  get solved() { return this.solvedAt !== null; }
  get full() { return this.p.sol.every((s, i) => s === null || this.entries[i]); }
  get correct() { return this.p.sol.every((s, i) => s === null || this.entries[i] === s); }

  select(cell) {
    if (this.p.sol[cell] === null) return;
    if (cell === this.cell) return this.toggleDir();
    this.cell = cell;
    if (this.p.cellSlots[cell][this.dir] === undefined) this.dir = this.other;
  }
  get other() { return this.dir === 'across' ? 'down' : 'across'; }
  toggleDir() { if (this.p.cellSlots[this.cell][this.other] !== undefined) this.dir = this.other; }

  selectSlot(index, preferEmpty = true) {
    const s = this.p.slots[index];
    this.dir = s.dir;
    this.cell = (preferEmpty && s.cells.find((i) => !this.entries[i])) ?? s.cells[0];
  }

  // Next (delta=1) or previous (delta=-1) clue, wrapping across -> down -> across.
  stepSlot(delta, needEmpty = false) {
    const n = this.p.slots.length;
    for (let k = 1; k <= n; k++) {
      const idx = (this.slot.index + delta * k + n * k) % n;
      if (!needEmpty || this.p.slots[idx].cells.some((i) => !this.entries[i])) return this.selectSlot(idx);
    }
  }

  locked(i) { return this.revealed[i] || this.solved; }

  type(letter) {
    if (this.solved) return;
    const i = this.cell;
    if (!this.locked(i)) { this.entries[i] = letter.toUpperCase(); this.wrong[i] = false; }
    const cells = this.slot.cells;
    const pos = cells.indexOf(i);
    const after = cells.slice(pos + 1);
    const empty = (c) => !this.entries[c];
    const next = this.skipFilled ? after.find(empty) ?? cells.slice(0, pos).find(empty) : after[0];
    if (next !== undefined) this.cell = next;
    else if (!this.full) this.stepSlot(1, true);
    else if (after.length) this.cell = after[0];
    this.checkSolved();
  }

  backspace() {
    if (this.solved) return;
    const i = this.cell;
    if (this.entries[i] && !this.locked(i)) { this.entries[i] = ''; this.wrong[i] = false; return; }
    const cells = this.slot.cells;
    const pos = cells.indexOf(i);
    if (pos > 0) this.cell = cells[pos - 1];
    else { this.stepSlot(-1); this.cell = this.slot.cells[this.slot.cells.length - 1]; }
    if (!this.locked(this.cell)) { this.entries[this.cell] = ''; this.wrong[this.cell] = false; }
  }

  // Arrow keys: along the current direction moves; across it switches direction first.
  move(dr, dc) {
    const along = (this.dir === 'across') === (dc !== 0);
    if (!along && this.p.cellSlots[this.cell][this.other] !== undefined) return void (this.dir = this.other);
    let r = Math.floor(this.cell / this.p.w), c = this.cell % this.p.w;
    for (;;) {
      r += dr; c += dc;
      if (r < 0 || c < 0 || r >= this.p.h || c >= this.p.w) return;
      if (this.p.sol[r * this.p.w + c] !== null) return this.select(r * this.p.w + c);
    }
  }

  scopeCells(scope) {
    return scope === 'cell' ? [this.cell] : scope === 'word' ? this.slot.cells : this.p.sol.map((s, i) => (s === null ? -1 : i)).filter((i) => i >= 0);
  }

  check(scope) {
    for (const i of this.scopeCells(scope)) this.wrong[i] = !!this.entries[i] && this.entries[i] !== this.p.sol[i];
  }

  reveal(scope) {
    let changed = 0;
    for (const i of this.scopeCells(scope)) {
      if (this.entries[i] !== this.p.sol[i]) { this.entries[i] = this.p.sol[i]; this.revealed[i] = true; changed++; }
      this.wrong[i] = false;
    }
    this.checkSolved();
    return changed;
  }

  // Hint ladder for the current clue: an easier clue, then one letter, then the word.
  nudge() {
    if (!this.nudged.includes(this.slot.index)) { this.nudged.push(this.slot.index); this.hints.nudges++; }
  }
  revealLetter() {
    const target = this.slot.cells.find((i) => this.entries[i] !== this.p.sol[i]);
    if (target === undefined) return;
    this.entries[target] = this.p.sol[target];
    this.revealed[target] = true;
    this.wrong[target] = false;
    this.hints.letters++;
    this.cell = target;
    this.checkSolved();
  }
  revealWord() { if (this.reveal('word')) this.hints.words++; }

  clear(scope) {
    for (const i of this.scopeCells(scope)) if (!this.revealed[i] || scope === 'puzzle') {
      this.entries[i] = ''; this.wrong[i] = false; if (scope === 'puzzle') this.revealed[i] = false;
    }
    if (scope === 'puzzle') { this.nudged = []; this.hints = { nudges: 0, letters: 0, words: 0 }; this.elapsed = 0; this.solvedAt = null; this.selectSlot(0); }
  }

  checkSolved() { if (!this.solved && this.correct) this.solvedAt = Date.now(); }

  // Wrong squares visible under autocheck: filled, incorrect, not yet checked.
  autoWrong(i) { return !!this.entries[i] && this.entries[i] !== this.p.sol[i]; }
}
