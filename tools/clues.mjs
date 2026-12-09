// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The clue bank: data/clues.txt, one answer per line.
//   ANSWER | clue | nudge (an easier second clue) | about (optional: a short fact shown after solving)
// Lines starting with # are comments. Later lines override earlier ones for the same answer.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLUES_FILE = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'data/clues.txt');

export function readClues(file = CLUES_FILE) {
  const bank = new Map();
  if (!fs.existsSync(file)) return bank;
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const [answer, clue, nudge, about = ''] = line.split('|').map((s) => s.trim());
    if (!/^[A-Z]+$/.test(answer) || !clue || !nudge) throw new Error(`clues.txt line ${i + 1} is malformed: ${line}`);
    bank.set(answer, { clue, nudge, about });
  });
  return bank;
}
