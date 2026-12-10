// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The puzzle screen: grid, clue bar, keyboard, hints, timer, and the solve moment.
import { Game } from './game.js';
import { settings, saveSettings, loadProgress, saveProgress, usedHints, fmtTime } from './store.js';
import { celebrate, constellationName, starPoints, starChart, tornEdge, rng } from './sky.js';
import { icon, openSheet, toast, longDate, esc, settingsHtml, settingsClick } from './ui.js';
import { encodeChallenge, challengesFor, cleanName } from './challenge.js';
import { isSignedIn, pushDirty } from './sync.js';
import { sound } from './sound.js';
import { burst, mochi } from './kawaii.js';

const ROWS = ['QWERTYUIOP', ' ASDFGHJKL ', '⇄ZXCVBNM⌫'];

export function renderPlay(app, puzzle, nav = { back: '#/' }) {
  const game = new Game(puzzle, loadProgress(puzzle.id) ?? {});
  game.skipFilled = settings.skipFilled;
  // Resume at the first clue that still has an empty square.
  const resume = puzzle.slots.find((s) => s.cells.some((i) => !game.entries[i]));
  if (resume && game.entries.some(Boolean)) game.selectSlot(resume.index, true);
  const wasSolved = game.solved;
  // Collection puzzles have no date: they're named after their series instead.
  const col = puzzle.collection, d = puzzle.date ? longDate(puzzle.date) : null;
  const label = col ? col.title : puzzle.theme ? 'Themed puzzle' : d.weekday;
  const title = col || puzzle.theme ? puzzle.title : `${d.monthDay} ${puzzle.kind === 'stella' ? 'Stella' : 'Daily'}`;
  const tag = col ? `${col.title} No. ${col.n}` : d.short; // on the stamp, the clipping and the share text

  app.innerHTML = `
  <section class="play">
    <header class="play-head">
      <a class="icon-btn" href="${nav.back}" aria-label="Back">${icon('back')}</a>
      <div class="title"><span class="label"><span class="label-name">${esc(label)}</span><span class="timer" role="timer" aria-label="Time spent"></span></span><h1>${esc(title)}</h1></div>
      <button class="check-btn" data-act="check" aria-label="Check the puzzle for wrong letters">${icon('check')}<span>Check</span></button>
      <button class="icon-btn" data-act="menu" aria-label="Puzzle options">${icon('more')}</button>
    </header>
    <div class="board-wrap"><div class="grid${puzzle.style === 'freeform' ? ' freeform' : ''}" role="grid" aria-label="Crossword grid, ${puzzle.w} by ${puzzle.h}" style="--w:${puzzle.w};--h:${puzzle.h}"></div></div>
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
  const gridEl = $('.grid'), timerEl = $('.timer'), clueEl = $('.cb-text'), listsEl = $('.lists'), announce = $('#announce'), checkBtn = $('.check-btn');
  const cells = puzzle.sol.map((s, i) => {
    const el = document.createElement('div');
    el.className = s === null ? 'cell block' : 'cell';
    el.role = 'gridcell';
    el.dataset.i = i;
    if (s !== null) el.innerHTML = `${puzzle.numbers[i] ? `<span class="num">${puzzle.numbers[i]}</span>` : ''}<span class="ltr"></span>`;
    gridEl.append(el);
    return el;
  });
  const ltrs = cells.map((el) => el.querySelector('.ltr')); // not lastChild: a tap ripple is briefly appended after it

  listsEl.innerHTML = ['across', 'down'].map((dir) => `<section><h3>${dir}</h3><ol>${puzzle.slots.filter((s) => s.dir === dir)
    .map((s) => `<li><button data-slot="${s.index}"><b>${s.num}</b><span>${esc(s.clue)}</span></button></li>`).join('')}</ol></section>`).join('');

  let lastSlot = -1, lastLetters = [...game.entries], wasFull = game.full;
  function paint() {
    const slot = game.slot;
    const wordCells = new Set(slot.cells);
    cells.forEach((el, i) => {
      if (puzzle.sol[i] === null) return;
      const ltr = ltrs[i];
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
    // A full grid that isn't right doesn't nag: the Check button lights up instead.
    // Once solved, the Check button becomes Results, which reopens the solved sheet and its notes.
    const mode = game.solved ? 'results' : 'check';
    if (checkBtn.dataset.act !== mode) {
      checkBtn.dataset.act = mode;
      checkBtn.innerHTML = game.solved ? `${icon('star')}<span>Results</span>` : `${icon('check')}<span>Check</span>`;
      checkBtn.ariaLabel = game.solved ? 'Show your results and the notes' : 'Check the puzzle for wrong letters';
    }
    checkBtn.classList.toggle('ready', game.full && !game.solved);
    if (game.full && !wasFull && !game.solved) announce.textContent = 'Grid full. Use Check to see which letters are wrong.';
    if (game.solved && !solvedShown) onSolved();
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
  // Keep the screen awake while you think, so the phone doesn't dim mid-clue. Let go on a solve, when you leave,
  // and after 3 quiet minutes (a puzzle left open on the table shouldn't drain the battery); any input asks again.
  let wake = null, asking = false, alive = true, idle;
  const letGo = () => { clearTimeout(idle); wake?.release().catch(() => {}); wake = null; };
  const stayAwake = async () => {
    clearTimeout(idle);
    idle = setTimeout(letGo, 180000);
    if (wake || asking || game.solved || document.hidden || !navigator.wakeLock) return;
    asking = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!alive || game.solved) lock.release().catch(() => {});
      else { wake = lock; lock.addEventListener('release', () => { if (wake === lock) wake = null; }); }
    } catch {} // refused (low battery, not allowed here): the screen just dims as usual
    asking = false;
  };
  const onVis = () => { tick = performance.now(); save(); if (!document.hidden) stayAwake(); }; // the browser drops the lock when hidden
  document.addEventListener('visibilitychange', onVis);

  function act(fn) { fn(); paint(); }
  const input = (key) => {
    if (game.solved) return;
    stayAwake();
    if (key === '⌫') { sound('del'); act(() => game.backspace()); }
    else if (key === '⇄') act(() => game.toggleDir());
    else if (/^[A-Z]$/.test(key)) { sound('key'); act(() => game.type(key)); }
  };

  gridEl.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.cell:not(.block)');
    if (!el) return;
    stayAwake();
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
    if (a === 'check') checkPuzzle();
    if (a === 'results') solvedSheet();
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
        <button class="rung" data-h="nudge" ${nudged ? 'disabled' : ''}><span class="step">1</span><span><strong>Nudge me</strong><span>${nudged ? 'Already showing under the clue' : 'A different way into the same answer'}</span></span></button>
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
        if (h === 'check') {
          const bad = game.slot.cells.some((i) => game.wrong[i]);
          sound(bad ? 'wrong' : 'ok');
          toast(bad ? 'Marked the wrong letters.' : 'Everything there is right.');
        } else if (!game.solved) sound('hint');
      });
    });
  }

  function menuSheet() {
    openSheet(`
      <h2>Puzzle options</h2>
      <div class="menu-group" ${game.solved ? 'hidden' : ''}><span class="label">Check</span><div class="seg"><button data-m="check:cell">Square</button><button data-m="check:word">Word</button><button data-m="check:puzzle">Puzzle</button></div></div>
      <div class="menu-group" ${game.solved ? 'hidden' : ''}><span class="label">Reveal</span><div class="seg"><button data-m="reveal:cell">Square</button><button data-m="reveal:word">Word</button><button data-m="reveal:puzzle">Puzzle</button></div></div>
      ${settingsHtml()}
      <div class="toggle"><span>How to play<small>Hints, the sky, challenges and crossword tips</small></span><a class="btn ghost" href="#/help">Open</a></div>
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
        if (what === 'check') {
          const bad = game.scopeCells(scope).some((i) => game.wrong[i]);
          sound(bad ? 'wrong' : 'ok');
          toast(bad ? 'Marked the wrong letters.' : 'No mistakes there.');
        }
      });
    });
  }

  // The Check button: marks every wrong letter in red, says how many.
  function checkPuzzle() {
    if (game.solved) return;
    const filled = game.scopeCells('puzzle').filter((i) => game.entries[i]);
    if (!filled.length) return toast('Fill in a few squares first.');
    act(() => game.check('puzzle'));
    const bad = filled.filter((i) => game.wrong[i]).length;
    sound(bad ? 'wrong' : 'ok');
    toast(bad ? `${bad} ${bad === 1 ? 'letter is' : 'letters are'} wrong. Marked in red.` : 'No mistakes so far.');
  }

  let solvedShown = wasSolved, solvedTimer = 0;
  const kawaiiSkin = () => document.documentElement.dataset.skin === 'kawaii';
  const stamp = (still) => gridEl.insertAdjacentHTML('beforeend', `<div class="stamp${still ? ' still' : ''}" aria-hidden="true">${kawaiiSkin() ? 'Purr-fect' : 'Solved'}<small>${kawaiiSkin() ? ':3' : esc(tag)}</small></div>`);
  function onSolved() {
    letGo();
    solvedShown = true;
    save();
    showTime();
    const night = document.documentElement.dataset.theme === 'night';
    if (night) celebrate(gridEl, puzzle, constellationName(starPoints(puzzle).featured.answer, usedHints(game.toJSON())));
    else {
      stamp(false);
      gridEl.classList.add('thud');
      if (kawaiiSkin()) burst(gridEl);
    }
    buzz();
    sound('solve');
    solvedTimer = setTimeout(solvedSheet, night ? 2600 : 1300);
  }

  async function friendsBoard(box, mySecs) {
    try {
      await pushDirty();
      const res = await fetch('/api/friends/results', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ puzzle: puzzle.id }) });
      if (!res.ok || !box.isConnected) return;
      const all = (await res.json()).results.filter((r) => !r.me);
      if (!all.length) return;
      // With many friends, show the three closest to your time; the account page has the full board.
      const others = all.length <= 4 ? all : [...all].sort((a, b) => Math.abs(a.secs - mySecs) - Math.abs(b.secs - mySecs)).slice(0, 3).sort((a, b) => a.secs - b.secs);
      const more = all.length - others.length;
      box.innerHTML = `<span class="label">Friends</span>${others.map((r) => {
        const diff = r.secs - mySecs;
        const verdict = diff > 0 ? `you were ${fmtTime(diff * 1000)} faster` : diff < 0 ? `${esc(r.name)} was ${fmtTime(-diff * 1000)} faster` : 'a dead heat';
        return `<p><span><b>${esc(r.name)}</b> · ${fmtTime(r.secs * 1000)} · ${r.hints ? `${r.hints} hint${r.hints > 1 ? 's' : ''}` : 'no hints'}</span><small>${verdict}</small></p>`;
      }).join('')}${more ? `<p class="more"><a href="#/account">${more} more friend${more > 1 ? 's' : ''} solved it</a></p>` : ''}`;
      box.hidden = false;
    } catch {} // offline or signed out: the sheet simply has no friends section
  }

  function solvedSheet() {
    if (document.querySelector('dialog.sheet[open]')) return;
    const hinted = usedHints(game.toJSON());
    const name = constellationName(starPoints(puzzle).featured.answer, hinted);
    const h = game.hints;
    // Count revealed squares, not hint presses, so a reveal from the menu shows up too.
    const shown = game.revealed.filter(Boolean).length;
    const parts = [h.nudges && `${h.nudges} nudge${h.nudges > 1 ? 's' : ''}`, shown && `${shown} square${shown > 1 ? 's' : ''} revealed`].filter(Boolean);
    const hintText = parts.length ? `with ${parts.join(', ')}` : hinted ? 'with some reveals' : 'no hints';
    const notes = puzzle.slots.filter((s) => s.about);
    const night = document.documentElement.dataset.theme === 'night';
    // Paper gets a newspaper clipping with the constellation printed as a star chart; night has it in the sky.
    const word = name.split(' ')[0], t = fmtTime(game.elapsed);
    const headlines = [`${word} cracked in ${t}`, `${word} falls in ${t}`, `Grid solved in ${t}`, `${t}, and ${word} is found`];
    const head = kawaiiSkin() ? `
      <div class="solved-head kawaii-head">
        ${mochi('hero')}
        <p class="big">Purr-fect! :3</p>
        <p class="time">${t} · ${hintText}</p>
        <p class="const">${icon('star')}${esc(name)} joins your sky</p>
      </div>` : night ? `
      <div class="solved-head">
        <p class="big">Solved.</p>
        <p class="time">${t} · ${hintText}</p>
        <p class="const">${icon('star')}You found ${esc(name)}</p>
      </div>` : `
      <div class="clip-wrap"><figure class="clipping" style="--torn:${tornEdge(puzzle.id)}">
        <span class="label">The Almanac · ${esc(tag)}</span>
        <h3>${esc(headlines[Math.floor(rng(puzzle.id)() * headlines.length)])}</h3>
        <p class="dek">${hintText === 'no hints' ? 'A clean solve, no hints.' : `Solved ${hintText}.`} A new star chart goes in the almanac.</p>
        ${starChart(puzzle)}
        <figcaption>${esc(name)}, charted from your grid</figcaption>
      </figure></div>`;
    // Friends who sent you this puzzle as a challenge: how you compare (time first, hints as a tiebreak note).
    const mySecs = Math.max(1, Math.floor(game.elapsed / 1000)), myHints = h.nudges + shown; // floor, like the time on screen
    const rivals = challengesFor(puzzle.id);
    const versus = rivals.length ? `<div class="versus"><span class="label">Challenges</span>${rivals.map((r) => {
      const diff = r.secs - mySecs;
      const verdict = diff > 0 ? `you were ${fmtTime(diff * 1000)} faster` : diff < 0 ? `${esc(r.name)} was ${fmtTime(-diff * 1000)} faster` : 'a dead heat';
      return `<p><span><b>${esc(r.name)}</b> · ${fmtTime(r.secs * 1000)} · ${r.hints ? `${r.hints} hint${r.hints > 1 ? 's' : ''}` : 'no hints'}</span><small>${verdict}</small></p>`;
    }).join('')}</div>` : '';
    openSheet(`${head}
      ${versus}
      <div class="versus" data-friends hidden></div>
      <label class="sign"><span>Sign your challenge</span><input class="name-input" data-sign maxlength="24" autocomplete="nickname" placeholder="Your name" value="${esc(settings.name)}"></label>
      <div class="solved-actions">
        <button class="btn" data-s="share">${icon('share')} Challenge a friend</button>
        <a class="btn ghost" href="${nav.next ? `#/play/${nav.next}` : nav.back}" data-s="home">${nav.next ? 'Next puzzle' : col ? 'Back to the collection' : 'Front page'}</a>
      </div>
      ${notes.length ? `<div class="notes"><span class="label">Notes from this grid</span>${notes.map((s) => `<p><b>${esc(s.answer)}</b>&ensp;${esc(s.about)}</p>`).join('')}</div>` : ''}`, (dlg, close) => {
      // Signed in: send this solve up, then show friends' times on the same puzzle.
      if (isSignedIn()) friendsBoard(dlg.querySelector('[data-friends]'), mySecs);
      dlg.addEventListener('input', (e) => {
        if (!e.target.matches('[data-sign]')) return;
        settings.name = cleanName(e.target.value);
        saveSettings();
      });
      dlg.addEventListener('click', async (e) => {
        const a = e.target.closest('[data-s]')?.dataset.s;
        if (a === 'home') close();
        if (a !== 'share') return;
        // Spoiler-free, like the best daily games: the grid's shape and which squares you got yourself, never a letter
        // (the constellation's name is made from an answer, so it stays out too). Your result rides in the link.
        const own = kawaiiSkin() ? '🩷' : '⬜';
        const rows = Array.from({ length: puzzle.h }, (_, r) => puzzle.sol.slice(r * puzzle.w, (r + 1) * puzzle.w)
          .map((ch, c) => (ch === null ? '⬛' : game.revealed[r * puzzle.w + c] ? '🟨' : own)).join(''));
        const kind = puzzle.kind === 'stella' ? ' · Stella' : '';
        const text = `Crossmin · ${tag}${kind}\n${rows.join('\n')}\n⏱ ${fmtTime(mySecs * 1000)} · ${myHints ? `${myHints} hint${myHints > 1 ? 's' : ''}` : 'no hints'}\nCan you beat it?`;
        const url = `${location.href.split('#')[0]}#/play/${puzzle.id}?c=${encodeChallenge({ name: settings.name, secs: mySecs, hints: myHints })}`;
        // Share menu first; if there isn't one (or it fails), copy; if copying is blocked too, say so.
        try {
          if (navigator.share) return void (await navigator.share({ text, url }));
        } catch (err) {
          if (err.name === 'AbortError') return; // they closed the share menu
        }
        try {
          await navigator.clipboard.writeText(`${text}\n${url}`);
          toast('Copied. Paste it to your friends.');
        } catch {
          toast('Couldn’t copy here. A screenshot works too!');
        }
      });
    });
  }

  showTime();
  paint();
  // Just arrived from a friend's challenge link: say who to beat (or, if already solved, where to compare).
  const ch = nav.challenge;
  if (ch) toast(wasSolved ? `${ch.name}: ${fmtTime(ch.secs * 1000)}. Compare in Results.` : `${ch.name} did this in ${fmtTime(ch.secs * 1000)}. Beat it!`);
  if (wasSolved) {
    gridEl.classList.add('solved');
    if (document.documentElement.dataset.theme === 'paper') stamp(true);
  }
  // Switching to paper on a solved grid prints the stamp (night hides it with CSS).
  const onTheme = () => { if (game.solved && document.documentElement.dataset.theme === 'paper' && !gridEl.querySelector('.stamp')) stamp(true); };
  addEventListener('themechange', onTheme);

  stayAwake();

  return () => {
    alive = false;
    letGo();
    clearInterval(timer);
    clearTimeout(solvedTimer); // leaving right after solving: don't pop the results over the next screen
    removeEventListener('themechange', onTheme);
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
