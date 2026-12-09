// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Crossmin: router and the front page.
import { parsePuzzle } from './game.js';
import { settings, saveSettings, stats, loadProgress, usedHints, fmtTime } from './store.js';
import { createSky, starPoints, constellationName } from './sky.js';
import { icon, openSheet, longDate, applyTheme, esc, settingsHtml, settingsClick } from './ui.js';
import { renderPlay } from './play.js';

const LAUNCH = '2026-12-01';
const app = document.getElementById('app');
const sky = createSky(document.getElementById('sky'));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// ?today=YYYY-MM-DD lets you preview another day's front page.
const today = new URLSearchParams(location.search).get('today') ?? iso(new Date());
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

let index = [];
let cleanup = null;
const puzzles = new Map();

async function getPuzzle(id) {
  if (!puzzles.has(id)) {
    const res = await fetch(`puzzles/${id}.ipuz`);
    if (!res.ok) throw new Error(`Puzzle ${id} not found`);
    puzzles.set(id, parsePuzzle(await res.json(), id));
  }
  return puzzles.get(id);
}

function thumb(entry, filled = []) {
  const w = entry.w, h = entry.mask.length / w;
  const cells = [...entry.mask].map((ch, i) => `<rect x="${i % w}" y="${Math.floor(i / w)}" width="1" height="1" class="${ch === '#' ? 'b' : filled[i] ? 'c done' : 'c'}"/>`).join('');
  return `<svg class="thumb" viewBox="-0.05 -0.05 ${w + 0.1} ${h + 0.1}" aria-hidden="true">${cells}<rect class="frame" width="${w}" height="${h}"/></svg>`;
}

function status(entry) {
  const p = loadProgress(entry.id);
  if (p?.solvedAt) return { cls: 'solved', text: `Solved · ${fmtTime(p.elapsed)}`, action: 'See your grid', p };
  if (p?.entries?.some(Boolean)) return { cls: '', text: `In progress · ${fmtTime(p.elapsed)}`, action: 'Continue', p };
  return { cls: '', text: 'Not started', action: 'Play', p };
}

function renderHome() {
  const d = longDate(today);
  const daily = index.filter((e) => !e.theme && e.date <= today);
  const todays = daily.at(-1);
  const past = daily.slice(0, -1).reverse();
  const themed = index.filter((e) => e.theme && e.date <= today).reverse();
  const st = stats(index, today);
  const issue = Math.round((new Date(`${today}T12:00`) - new Date(`${LAUNCH}T12:00`)) / 864e5) + 1;
  const night = document.documentElement.dataset.theme === 'night';
  const s = todays && status(todays);
  const isToday = todays?.date === today;

  const row = (e, i) => {
    const st = status(e), dd = longDate(e.date);
    return `<li style="--i:${i}"><a href="#/play/${e.id}">${thumb(e, st.p?.entries)}<span class="day">${esc(e.theme ? e.title : dd.monthDay)}<small>${e.theme ? `Themed · ${dd.short}` : dd.weekday}</small></span><span class="leader"></span><span class="status ${st.cls}">${st.text}</span></a></li>`;
  };

  app.innerHTML = `
  <div class="home">
    <nav class="topbar" aria-label="Quick settings">
      <button class="icon-btn" data-h="theme" aria-label="${night ? 'Switch to paper' : 'Switch to night'}">${icon(night ? 'sun' : 'moon')}</button>
      <button class="icon-btn" data-h="settings" aria-label="Settings">${icon('sliders')}</button>
    </nav>
    <header class="masthead">
      <div class="dateline"><span class="label">Vol. I · No. ${issue}</span><span class="label">${d.full}</span><span class="label">No ads</span></div>
      <h1 class="nameplate">Cross<em>min</em></h1>
      <p class="motto">Every square fit to fill</p>
    </header>
    ${todays ? `
    <section class="lead" aria-labelledby="lead-title">
      <a class="lead-link" href="#/play/${todays.id}">
        <div>
          <span class="label">${isToday ? 'Today’s mini' : 'Latest mini'}</span>
          <h2 id="lead-title">${longDate(todays.date).weekday}’s puzzle</h2>
          <p class="meta">${todays.w}×${todays.mask.length / todays.w}${s.p ? ` · ${s.text}` : ` · ${[...todays.mask].filter((c) => c !== '#').length} squares`}</p>
          <span class="btn">${s.action}</span>
        </div>
        ${thumb(todays, s.p?.entries)}
      </a>
    </section>` : `<p class="empty-note">Today’s edition hasn’t been printed yet.</p>`}
    <section class="record" aria-label="Your record">
      <div><span class="label">Solved</span><b>${st.solved}</b></div>
      <div><span class="label">Streak</span><b>${st.streak} ${st.streak === 1 ? 'day' : 'days'}</b></div>
      <div><span class="label">Best time</span><b>${st.best ? fmtTime(st.best) : '–'}</b></div>
    </section>
    ${themed.length ? `<div class="section-head"><h2>Specials</h2><span class="label">Themed</span></div><ol class="archive">${themed.map(row).join('')}</ol>` : ''}
    <div class="section-head"><h2>From the archive</h2><span class="label">${past.length} ${past.length === 1 ? 'puzzle' : 'puzzles'}</span></div>
    ${past.length ? `<ol class="archive">${past.map(row).join('')}</ol>` : `<p class="empty-note">The archive starts tomorrow.</p>`}
    <footer class="colophon">
      <button data-h="about">About Crossmin</button>
      <button data-h="settings">Settings</button>
      <a href="https://github.com/cocsmin/crossmin">Source</a>
      <p class="copyright">© 2026 Cosmin Secrier. All rights reserved.</p>
    </footer>
  </div>`;

  app.querySelector('.home').addEventListener('click', (e) => {
    const h = e.target.closest('[data-h]')?.dataset.h;
    if (h === 'theme') {
      settings.theme = document.documentElement.dataset.theme === 'night' ? 'paper' : 'night';
      saveSettings();
      applyTheme(e.target.closest('button'));
    }
    if (h === 'settings') openSheet(`<h2>Settings</h2><p class="sub">Saved on this device.</p>${settingsHtml()}`, (dlg) => dlg.addEventListener('click', (ev) => settingsClick(ev, dlg)));
    if (h === 'about') aboutSheet();
  });
  showConstellations(daily);
}

// Every solved puzzle hangs its constellation in the night sky.
async function showConstellations(daily) {
  const solved = daily.filter((e) => loadProgress(e.id)?.solvedAt);
  const list = await Promise.all(solved.map(async (e) => {
    const p = await getPuzzle(e.id).catch(() => null);
    if (!p) return null;
    const { featured, pts, edges } = starPoints(p);
    return { id: e.id, pts, edges, n: p.w, name: constellationName(featured.answer, usedHints(loadProgress(e.id))) };
  }));
  sky.setSaved(list.filter(Boolean));
}

function aboutSheet() {
  openSheet(`
    <h2>About Crossmin</h2>
    <div class="about">
      <p>A tiny daily crossword for Cosmin and friends. No ads, no daily limits, and hints whenever you want them: a nudge, a letter, or the whole word.</p>
      <p><b>How to play.</b> Tap a square to start. Tap it again, or tap the clue, to switch between across and down. The light bulb opens the hints.</p>
      <p><b>Your sky.</b> In night mode, every puzzle you solve becomes a constellation named after its star answer: Major if you used no hints, Minor if you did.</p>
      <p><b>On your phone.</b> Add Crossmin to your home screen (Share, then Add to Home Screen) and it opens like an app, even offline.</p>
      <p><b>Copyright.</b> © 2026 Cosmin Secrier. All rights reserved. The code, puzzles, clues and artwork may not be copied or reused without permission. The <a href="https://github.com/cocsmin/crossmin">source</a> is public to read.</p>
      <p><b>Credits.</b> Grids are built with <a href="https://www.spreadthewordlist.com/">Spread the Wordlist</a> by Brooke Husic and Enrique Henestroza Anguiano (CC BY-NC-SA 4.0), with word frequencies from <a href="https://github.com/hermitdave/FrequencyWords">FrequencyWords</a> by Hermit Dave (CC BY-SA 4.0). Neither list is included in the site. Type is Newsreader (© The Newsreader Project Authors) and Archivo (© The Archivo Project Authors), both under the SIL Open Font License 1.1. <a href="https://github.com/cocsmin/crossmin/blob/main/CREDITS.md">Full credits</a>.</p>
      <p><b>Privacy.</b> Your progress is saved in this browser only. Nothing is tracked.</p>
    </div>`);
}

async function route() {
  const m = location.hash.match(/^#\/play\/([\w-]+)$/);
  const toPlay = !!m;
  let puzzle = null;
  if (toPlay) {
    puzzle = await getPuzzle(m[1]).catch(() => null);
    if (!puzzle) return void (location.hash = '#/');
  }
  const render = () => {
    cleanup?.();
    cleanup = null;
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    if (toPlay) cleanup = renderPlay(app, puzzle);
    else renderHome();
    scrollTo(0, 0);
    onScroll();
  };
  document.documentElement.classList.toggle('back', !toPlay);
  if (document.startViewTransition && !reduce.matches && !document.hidden && app.childElementCount) document.startViewTransition(render).ready.catch(() => {});
  else render();
}

// Sunset scroll: the dusk glow sinks and the stars come out as you scroll down the front page.
let ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    const v = Math.min(1, scrollY / (innerHeight * 1.1));
    document.documentElement.style.setProperty('--scroll', v.toFixed(3));
    sky.setScroll(v);
    ticking = false;
  });
}
addEventListener('scroll', onScroll, { passive: true });

function syncSky() { document.documentElement.dataset.theme === 'night' ? sky.start() : sky.stop(); }
addEventListener('themechange', () => {
  syncSky();
  const btn = app.querySelector('[data-h="theme"]');
  if (btn) { const night = document.documentElement.dataset.theme === 'night'; btn.innerHTML = icon(night ? 'sun' : 'moon'); btn.ariaLabel = night ? 'Switch to paper' : 'Switch to night'; }
});
addEventListener('hashchange', route);

(async () => {
  try {
    index = await (await fetch('puzzles/index.json', { cache: 'no-cache' })).json();
  } catch {
    app.innerHTML = '<p class="empty-note" style="padding:40px">Couldn’t load the puzzles. Check your connection and refresh.</p>';
    return;
  }
  syncSky();
  route();
  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') navigator.serviceWorker.register('sw.js');
})();
