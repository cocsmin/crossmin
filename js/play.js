// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The puzzle screen: grid, clue bar, keyboard, hints, timer, and the solve moment.
import { Game } from './game.js';
import { settings, loadProgress, saveProgress, usedHints, fmtTime } from './store.js';
import { celebrate, constellationName, starPoints } from './sky.js';
import { icon, openSheet, toast, longDate, esc, settingsHtml, settingsClick } from './ui.js';

const ROWS = ['QWERTYUIOP', ' ASDFGHJKL ', '⇄ZXCVBNM⌫'];

export function renderPlay(app, puzzle) {
  const game = new Game(puzzle, loadProgress(puzzle.id) ?? {});
  game.skipFilled = settings.skipFilled;
  // Resume at the first clue that still has an empty square.
  const resume = puzzle.slots.find((s) => s.cells.some((i) => !game.entries[i]));
  if (resume && game.entries.some(Boolean)) game.selectSlot(resume.index, true);
  const wasSolved = game.solved;
  const d = longDate(puzzle.date);

  app.innerHTML = `
  <section class="play">
    <header class="play-head">
      <a class="icon-btn" href="#/" aria-label="Back to the front page">${icon('back')}</a>
      <div class="title"><span class="label">${puzzle.theme ? 'Themed puzzle' : d.weekday}</span><strong>${esc(puzzle.theme ? puzzle.title : `${d.monthDay} Mini`)}</strong></div>
      <span class="timer" role="timer" aria-label="Time spent"></span>
      <button class="icon-btn" data-act="menu" aria-label="Puzzle options">${icon('more')}</button>
    </header>
    <div class="board-wrap"><div class="grid" role="grid" aria-label="Crossword grid, ${puzzle.w} by ${puzzle.h}" style="--w:${puzzle.w};--h:${puzzle.h}"></div></div>
    <div class="cluebar">
      <button class="cb-nav" data-act="prev" aria-label="Previous clue">${icon('left')}</button>
      <button class="cb-text" data-act="flip" aria-label="Switch direction"></button>
      <button class="cb-hint" data-act="hint" aria-label="Hints for this clue">${icon('bulb')}</button>
      <button class="cb-nav" data-act="next" aria-label="Next clue">${icon('right')}</button>
    </div>
    <div class="lists"></div>
    <div class="kb" role="group" aria-label="Keyboard">${ROWS.map((row) => `<div class="kb-row">${[...row].map(keyHtml).join('')}</div>`).join('')}</div>
    <p class="vh" aria-live="polite" id="announce"></p>
  </section>`;

  const $ = (s) => app.querySelector(s);
  const gridEl = $('.grid'), timerEl = $('.timer'), clueEl = $('.cb-text'), listsEl = $('.lists'), announce = $('#announce');
  const cells = puzzle.sol.map((s, i) => {
    const el = document.createElement('div');
    el.className = s === null ? 'cell block' : 'cell';
    el.role = 'gridcell';
    el.dataset.i = i;
    if (s !== null) el.innerHTML = `${puzzle.numbers[i] ? `<span class="num">${puzzle.numbers[i]}</span>` : ''}<span class="ltr"></span>`;
    gridEl.append(el);
    return el;
  });

  listsEl.innerHTML = ['across', 'down'].map((dir) => `<section><h3>${dir}</h3><ol>${puzzle.slots.filter((s) => s.dir === dir)
    .map((s) => `<li><button data-slot="${s.index}"><b>${s.num}</b><span>${esc(s.clue)}</span></button></li>`).join('')}</ol></section>`).join('');

  let lastSlot = -1, lastLetters = [...game.entries], wasFull = game.full;
  function paint() {
    const slot = game.slot;
    const wordCells = new Set(slot.cells);
    cells.forEach((el, i) => {
      if (puzzle.sol[i] === null) return;
      const ltr = el.lastChild;
      if (ltr.textContent !== game.entries[i]) {
        ltr.textContent = game.entries[i];
        ltr.classList.remove('ink');
        if (game.entries[i] && lastLetters[i] !== game.entries[i]) { void ltr.offsetWidth; ltr.classList.add('ink'); }
      }
      el.classList.toggle('active', i === game.cell && !game.solved);
      el.classList.toggle('in-word', wordCells.has(i) && !game.solved);
      el.classList.toggle('wrong', !game.solved && (game.wrong[i] || (settings.autocheck && game.autoWrong(i))));
      el.classList.toggle('revealed', game.revealed[i]);
      el.ariaLabel = `${game.entries[i] || 'blank'}${puzzle.numbers[i] ? `, ${puzzle.numbers[i]}` : ''}`;
      el.ariaSelected = i === game.cell;
    });
    lastLetters = [...game.entries];
    gridEl.classList.toggle('solved', game.solved);
    const nudge = game.nudged.includes(slot.index) && slot.nudge;
    clueEl.innerHTML = `<span class="cb-line"><span class="cb-num">${slot.num}${slot.dir === 'across' ? 'A' : 'D'}</span><span class="cb-clue">${esc(slot.clue)}</span></span>${nudge ? `<span class="cb-nudge">${esc(nudge)}</span>` : ''}`;
    listsEl.querySelectorAll('[data-slot]').forEach((b) => {
      const s = puzzle.slots[b.dataset.slot];
      b.classList.toggle('cur', s.index === slot.index);
      b.classList.toggle('done', s.cells.every((i) => game.entries[i]));
    });
    if (slot.index !== lastSlot) {
      lastSlot = slot.index;
      announce.textContent = `${slot.num} ${slot.dir}: ${slot.clue}. ${slot.cells.length} letters.`;
      listsEl.querySelector(`[data-slot="${slot.index}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    save();
    if (game.solved && !solvedShown) onSolved();
    else if (game.full && !wasFull && !game.solved) toast('Not quite. Some squares are off.');
    wasFull = game.full;
  }

  const save = () => saveProgress(puzzle.id, game.toJSON());
  const buzz = () => settings.haptics && navigator.vibrate?.(8);

  // Timer: counts only while this screen is visible and the puzzle is unsolved.
  let tick = performance.now();
  const showTime = () => { timerEl.hidden = !settings.timer; timerEl.textContent = fmtTime(game.elapsed); };
  const timer = setInterval(() => {
    const now = performance.now();
    if (!document.hidden && !game.solved) game.elapsed += now - tick;
    tick = now;
    showTime();
    if (Math.round(game.elapsed / 1000) % 5 === 0) save();
  }, 1000);
  const onVis = () => { tick = performance.now(); save(); };
  document.addEventListener('visibilitychange', onVis);

  function act(fn) { fn(); paint(); }
  const input = (key) => {
    if (key === '⌫') act(() => game.backspace());
    else if (key === '⇄') act(() => game.toggleDir());
    else if (/^[A-Z]$/.test(key)) act(() => game.type(key));
  };

  gridEl.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.cell:not(.block)');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const ring = Object.assign(document.createElement('span'), { className: 'ripple' });
    ring.style.setProperty('--x', `${e.clientX - r.left}px`); ring.style.setProperty('--y', `${e.clientY - r.top}px`);
    el.append(ring);
    ring.addEventListener('animationend', () => ring.remove());
    act(() => game.select(Number(el.dataset.i)));
  });

  const kb = $('.kb');
  kb.addEventListener('pointerdown', (e) => {
    const k = e.target.closest('.key');
    if (!k || k.classList.contains('spacer')) return;
    e.preventDefault();
    k.classList.add('down');
    buzz();
    input(k.dataset.k);
  });
  const lift = () => kb.querySelectorAll('.down').forEach((k) => k.classList.remove('down'));
  kb.addEventListener('pointerup', lift); kb.addEventListener('pointercancel', lift); kb.addEventListener('pointerleave', lift);
  kb.addEventListener('click', (e) => { const k = e.target.closest('.key'); if (k && e.detail === 0) input(k.dataset.k); }); // keyboard-activated buttons

  listsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-slot]'); if (b) act(() => game.selectSlot(Number(b.dataset.slot))); });

  app.querySelector('.play').addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'prev') act(() => game.stepSlot(-1));
    if (a === 'next') act(() => game.stepSlot(1));
    if (a === 'flip') act(() => game.toggleDir());
    if (a === 'hint') hintSheet();
    if (a === 'menu') menuSheet();
  });

  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const k = e.key;
    if (/^[a-z]$/i.test(k)) input(k.toUpperCase());
    else if (k === 'Backspace' || k === 'Delete') input('⌫');
    else if (k === ' ') act(() => game.toggleDir());
    else if (k === 'Tab' || k === 'Enter') act(() => game.stepSlot(e.shiftKey ? -1 : 1));
    else if (k.startsWith('Arrow')) act(() => game.move(...{ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k]));
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', onKey);

  function hintSheet() {
    if (game.solved) return;
    const s = game.slot, name = `${s.num} ${s.dir === 'across' ? 'Across' : 'Down'}`;
    const nudged = game.nudged.includes(s.index);
    openSheet(`
      <h2>Stuck on ${name}?</h2>
      <p class="sub">${esc(s.clue)}</p>
      <div class="ladder">
        <button class="rung" data-h="nudge" ${nudged ? 'disabled' : ''}><span class="step">1</span><span><strong>Nudge me</strong><span>${nudged ? 'Already showing under the clue' : 'An easier clue for the same answer'}</span></span></button>
        <button class="rung" data-h="letter"><span class="step">2</span><span><strong>Show a letter</strong><span>Fills one square in this word</span></span></button>
        <button class="rung" data-h="word"><span class="step">3</span><span><strong>Show the word</strong><span>Fills all of ${name}</span></span></button>
        <button class="rung" data-h="check"><span class="step">${icon('check')}</span><span><strong>Check this word</strong><span>Marks any wrong letters</span></span></button>
      </div>
      <p class="note">Hints are unlimited. Use as many as you like.</p>`, (dlg, close) => {
      dlg.addEventListener('click', (e) => {
        const h = e.target.closest('[data-h]')?.dataset.h;
        if (!h) return;
        close();
        act(() => ({ nudge: () => game.nudge(), letter: () => game.revealLetter(), word: () => game.revealWord(), check: () => game.check('word') })[h]());
        if (h === 'check') toast(game.slot.cells.some((i) => game.wrong[i]) ? 'Marked the wrong letters.' : 'Everything there is right.');
      });
    });
  }

  function menuSheet() {
    openSheet(`
      <h2>Puzzle options</h2>
      <div class="menu-group" ${game.solved ? 'hidden' : ''}><span class="label">Check</span><div class="seg"><button data-m="check:cell">Square</button><button data-m="check:word">Word</button><button data-m="check:puzzle">Puzzle</button></div></div>
      <div class="menu-group" ${game.solved ? 'hidden' : ''}><span class="label">Reveal</span><div class="seg"><button data-m="reveal:cell">Square</button><button data-m="reveal:word">Word</button><button data-m="reveal:puzzle">Puzzle</button></div></div>
      ${settingsHtml()}
      <div class="toggle"><span>Start over<small>Clears every square and the timer</small></span><button class="btn ghost danger" data-m="clear">Clear</button></div>`, (dlg, close) => {
      dlg.addEventListener('click', (e) => {
        if (settingsClick(e, dlg, () => { game.skipFilled = settings.skipFilled; showTime(); paint(); })) return;
        const m = e.target.closest('[data-m]')?.dataset.m;
        if (!m) return;
        if (m === 'clear') {
          const b = e.target.closest('[data-m]');
          if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again'; return; } // two taps instead of a native confirm()
          close(); solvedShown = false; gridEl.querySelector('.stamp')?.remove(); act(() => game.clear('puzzle')); tick = performance.now(); showTime(); return;
        }
        const [what, scope] = m.split(':');
        close();
        act(() => game[what](scope));
        if (what === 'check') toast(game.scopeCells(scope).some((i) => game.wrong[i]) ? 'Marked the wrong letters.' : 'No mistakes there.');
      });
    });
  }

  let solvedShown = wasSolved;
  const stamp = (still) => gridEl.insertAdjacentHTML('beforeend', `<div class="stamp${still ? ' still' : ''}" aria-hidden="true">Solved<small>${d.short}</small></div>`);
  function onSolved() {
    solvedShown = true;
    save();
    showTime();
    const hinted = usedHints(game.toJSON());
    const name = constellationName(starPoints(puzzle).featured.answer, hinted);
    const night = document.documentElement.dataset.theme === 'night';
    if (night) celebrate(gridEl, puzzle, name);
    else {
      stamp(false);
      gridEl.classList.add('thud');
    }
    buzz();
    setTimeout(() => solvedSheet(name, hinted), night ? 2600 : 1300);
  }

  function solvedSheet(name, hinted) {
    const h = game.hints;
    const parts = [h.nudges && `${h.nudges} nudge${h.nudges > 1 ? 's' : ''}`, h.letters && `${h.letters} letter${h.letters > 1 ? 's' : ''}`, h.words && `${h.words} word${h.words > 1 ? 's' : ''}`].filter(Boolean);
    const hintText = parts.length ? `with ${parts.join(', ')}` : hinted ? 'with some reveals' : 'no hints';
    const notes = puzzle.slots.filter((s) => s.about);
    openSheet(`
      <div class="solved-head">
        <p class="big">Solved.</p>
        <p class="time">${fmtTime(game.elapsed)} · ${hintText}</p>
        <p class="const">✦ You found ${esc(name)}</p>
      </div>
      <div class="solved-actions">
        <button class="btn" data-s="share">${icon('share')} Share</button>
        <a class="btn ghost" href="#/" data-s="home">Front page</a>
      </div>
      ${notes.length ? `<div class="notes"><span class="label">Notes from this grid</span>${notes.map((s) => `<p><b>${s.answer}</b>&ensp;${esc(s.about)}</p>`).join('')}</div>` : ''}`, (dlg, close) => {
      dlg.addEventListener('click', async (e) => {
        const a = e.target.closest('[data-s]')?.dataset.s;
        if (a === 'home') close();
        if (a !== 'share') return;
        const text = `Crossmin, ${d.short}\n✦ Solved in ${fmtTime(game.elapsed)}, ${hintText}\n${name}`;
        const url = location.href.split('#')[0];
        try {
          if (navigator.share) await navigator.share({ text, url });
          else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Copied. Paste it to your friends.'); }
        } catch {}
      });
    });
  }

  showTime();
  paint();
  if (wasSolved) {
    gridEl.classList.add('solved');
    if (document.documentElement.dataset.theme === 'paper') stamp(true);
  }

  return () => {
    clearInterval(timer);
    save();
    removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
  };
}

function keyHtml(ch) {
  if (ch === ' ') return '<span class="key spacer" aria-hidden="true"></span>';
  if (ch === '⌫') return `<button class="key wide" data-k="⌫" aria-label="Delete">${icon('del')}</button>`;
  if (ch === '⇄') return `<button class="key wide" data-k="⇄" aria-label="Switch direction">${icon('swap')}</button>`;
  return `<button class="key" data-k="${ch}">${ch}</button>`;
}
