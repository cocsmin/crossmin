// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The clue bank: data/clues.txt, one answer per line.
//   ANSWER | clue | nudge (an easier second clue) | about (optional: a short fact shown after solving)
// Lines starting with # are comments. Later lines override earlier ones for the same answer.
// Extra clues for a word that comes back often: ANSWER/2 | clue | nudge | about, then /3, /4...
// The build rotates them so the same clue never shows twice within a week (see tools/build.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLUES_FILE = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'data/clues.txt');

export function readClues(file = CLUES_FILE) {
  const bank = new Map();
  if (!fs.existsSync(file)) return bank;
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const [key, clue, nudge, about = ''] = line.split('|').map((s) => s.trim());
    const [, answer, n] = key.match(/^([A-Z]+)(?:\/(\d+))?$/) ?? [];
    if (!answer || !clue || !nudge || n === '0' || n === '1') throw new Error(`clues.txt line ${i + 1} is malformed: ${line}`);
    if (!n) { bank.set(answer, { clue, nudge, about, alts: bank.get(answer)?.alts ?? [] }); return; }
    const base = bank.get(answer);
    if (!base) throw new Error(`clues.txt line ${i + 1}: ${answer}/${n} comes before ${answer}'s main clue`);
    base.alts[n - 2] = { clue, nudge, about };
  });
  return bank;
}
