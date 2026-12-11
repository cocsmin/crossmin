// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Crossmin: router and the front page.
import { parsePuzzle } from './game.js';
import { settings, saveSettings, stats, loadProgress, usedHints, fmtTime } from './store.js';
import { createSky, starPoints, constellationName, starChart } from './sky.js';
import { icon, openSheet, toast, longDate, applyTheme, setSkin, esc, settingsHtml, settingsClick } from './ui.js';
import { kawaii, mochi } from './kawaii.js';
import { renderPlay } from './play.js';
import { decodeChallenge, saveChallenge } from './challenge.js';
import { helpHtml } from './help.js';
import { mountAccount } from './account.js';
import { privacyHtml } from './privacy.js';
import { syncNow, onSyncChange } from './sync.js';
import { taglineFor } from './taglines.js';

const LAUNCH = '2026-12-01';
const app = document.getElementById('app');
const sky = createSky(document.getElementById('sky'));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
// ?today=YYYY-MM-DD previews another day's front page, on your own machine only (so nobody plays ahead online).
const todayNow = () => (local && new URLSearchParams(location.search).get('today')) || iso(new Date());
let today = todayNow();
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

let index = [];
let collections = []; // [{ slug, title, blurb, puzzles: [{ id, n, title, w, mask }] }]
let folders = []; // [{ slug, name, blurb, soon, series: [collection slugs] }] from puzzles/categories.json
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
  const free = entry.style === 'freeform'; // criss-cross: draw only the squares, no black ones and no frame
  const cells = [...entry.mask].map((ch, i) => (free && ch === '#' ? '' : `<rect x="${i % w}" y="${Math.floor(i / w)}" width="1" height="1" class="${ch === '#' ? 'b' : filled[i] ? 'c done' : 'c'}"/>`)).join('');
  return `<svg class="thumb${free ? ' free' : ''}" viewBox="-0.05 -0.05 ${w + 0.1} ${h + 0.1}" aria-hidden="true">${cells}${free ? '' : `<rect class="frame" width="${w}" height="${h}"/>`}</svg>`;
}

function status(entry) {
  const p = loadProgress(entry.id, entry.mask.length);
  if (p?.solvedAt) return { cls: 'solved', text: `Solved · ${fmtTime(p.elapsed)}`, action: 'See your grid', p };
  if (p?.entries?.some(Boolean)) return { cls: '', text: `In progress · ${fmtTime(p.elapsed)}`, action: 'Continue', p };
  return { cls: '', text: 'Not started', action: 'Play', p };
}

const row = (e, i, name, sub) => {
  const st = status(e);
  return `<li style="--i:${i}"><a href="#/play/${e.id}">${thumb(e, st.p?.entries)}<span class="day">${esc(name)}<small>${esc(sub)}</small></span><span class="leader"></span><span class="status ${st.cls}">${st.text}</span></a></li>`;
};
const solvedIn = (c) => c.puzzles.filter((e) => loadProgress(e.id, e.mask.length)?.solvedAt).length;

function topbar(back) {
  const night = document.documentElement.dataset.theme === 'night';
  return `<nav class="topbar" aria-label="Quick settings">
      ${back ? `<a class="icon-btn back" href="${back}" aria-label="Back">${icon('back')}</a>` : ''}
      <button class="icon-btn" data-h="theme" aria-label="${night ? 'Switch to paper' : 'Switch to night'}">${icon(night ? 'sun' : 'moon')}</button>
      <a class="icon-btn" href="#/help" aria-label="How Crossmin works">${icon('help')}</a>
      <a class="icon-btn" href="#/account" aria-label="Your account">${icon('user')}</a>
      <button class="icon-btn" data-h="settings" aria-label="Settings">${icon('sliders')}</button>
    </nav>`;
}

const colophon = () => `<footer class="colophon">
      <button data-h="about">About Crossmin</button>
      <a href="#/help">How it works</a>
      <a href="#/account">Account</a>
      <a href="#/privacy">Privacy</a>
      <button data-h="install" ${installed() ? 'hidden' : ''}>Add to home screen</button>
      <button data-h="settings">Settings</button>
      <a href="https://github.com/cocsmin/crossmin">Source</a>
      <p class="copyright">© 2026 Cosmin Secrier. All rights reserved.</p>
    </footer>`;

function bindChrome(root) {
  root.addEventListener('click', (e) => {
    const h = e.target.closest('[data-h]')?.dataset.h;
    if (h === 'theme') {
      settings.theme = document.documentElement.dataset.theme === 'night' ? 'paper' : 'night';
      saveSettings();
      applyTheme(e.target.closest('button'));
    }
    if (h === 'settings') openSheet(`<h2>Settings</h2><p class="sub">Saved on this device.</p>${settingsHtml()}`, (dlg) => dlg.addEventListener('click', (ev) => settingsClick(ev, dlg)));
    if (h === 'about') aboutSheet();
    if (h === 'install') installSheet();
  });
}

// Collections tab: big folders (Games, Movies & TV shows, and some still being built). A folder opens its series; a series opens its puzzles.
const inFolder = (f) => f.series.map((slug) => collections.find((c) => c.slug === slug)).filter(Boolean);
const folderOf = (c) => folders.find((f) => f.series.includes(c.slug));
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function folderCard(f, i) {
  const list = inFolder(f);
  if (!list.length) return `<li class="folder soon" style="--i:${i}"><a href="#/cat/${f.slug}"><h2>${esc(f.name)}</h2><span class="label">Soon</span></a></li>`;
  const all = list.flatMap((c) => c.puzzles), done = list.reduce((n, c) => n + solvedIn(c), 0);
  return `<li class="folder" style="--i:${i}"><a href="#/cat/${f.slug}">
      <span class="minis">${list.map((c) => `<span${c.skin ? ` data-skin="${esc(c.skin)}"` : ''}>${thumb(c.puzzles[0])}</span>`).join('')}</span>
      <h2>${esc(f.name)}</h2>
      <span class="label">${count(list.length, 'series', 'series')} · ${count(all.length, 'puzzle')}</span>
      <span class="progress" style="--p:${done / all.length}"><span></span></span>
      <span class="label">${done ? `${done} of ${all.length} solved` : 'Not started'}</span>
    </a></li>`;
}

function collectionsHtml() {
  const open = folders.filter((f) => inFolder(f).length), soon = folders.filter((f) => !inFolder(f).length);
  return `<div class="section-head"><h2>Folders</h2><span class="label">${count(open.length, 'folder')}</span></div>
    <ol class="folders">${open.map(folderCard).join('')}</ol>
    ${soon.length ? `<div class="section-head"><h2>Coming later</h2><span class="label">Under construction</span></div>
    <ol class="folders soon-list">${soon.map(folderCard).join('')}</ol>` : ''}`;
}

function seriesCard(c, i) {
  const done = solvedIn(c), total = c.puzzles.length, sizes = [...new Set(c.puzzles.map((e) => `${e.w}×${e.mask.length / e.w}`))].join(', ');
  return `<li style="--i:${i}"${c.skin ? ` data-skin="${esc(c.skin)}"` : ''}><a href="#/c/${c.slug}">${c.skin === 'kawaii' ? mochi('mini') : ''}<span class="label">${count(total, 'puzzle')} · ${sizes}</span><h2>${esc(c.title)}</h2>${c.subtitle ? `<p class="subtitle">${esc(c.subtitle)}</p>` : ''}${c.blurb ? `<p>${esc(c.blurb)}</p>` : ''}<span class="progress" style="--p:${total ? done / total : 0}"><span></span></span><span class="label">${done ? `${done} of ${total} solved` : 'Not started'}</span></a></li>`;
}

function renderCategory(f) {
  const list = inFolder(f);
  app.innerHTML = `
  <div class="home">
    ${topbar('#/collections')}
    <header class="col-head">
      <span class="label">Collections</span>
      <h1>${esc(f.name)}</h1>
      ${f.blurb ? `<p>${esc(f.blurb)}</p>` : ''}
      ${list.length ? `<span class="label">${count(list.length, 'series', 'series')}</span>` : ''}
    </header>
    ${list.length ? `<ol class="collections">${list.map(seriesCard).join('')}</ol>` : `
    <section class="construction" aria-labelledby="soon-h">
      <div class="tape" aria-hidden="true"></div>
      <h2 id="soon-h">Under construction</h2>
      <p>${esc(f.soon ?? 'This folder is still being built. Puzzles are coming later.')}</p>
      <a class="btn ghost" href="#/collections">See the open folders</a>
    </section>`}
    ${colophon()}
  </div>`;
  bindChrome(app.querySelector('.home'));
}

function renderCollection(c) {
  const done = solvedIn(c);
  app.innerHTML = `
  <div class="home">
    ${topbar(folderOf(c) ? `#/cat/${folderOf(c).slug}` : '#/collections')}
    <header class="col-head">
      ${c.skin === 'kawaii' ? `<div class="mascot">${mochi()}<span class="bubble">:3</span></div>` : ''}
      <span class="label">${esc(folderOf(c)?.name ?? 'Collection')}</span>
      <h1>${esc(c.title)}</h1>
      ${c.subtitle ? `<p class="subtitle">${esc(c.subtitle)}</p>` : ''}
      ${c.blurb ? `<p>${esc(c.blurb)}</p>` : ''}
      <span class="progress" style="--p:${c.puzzles.length ? done / c.puzzles.length : 0}"><span></span></span>
      <span class="label">${done} of ${c.puzzles.length} solved</span>
    </header>
    <ol class="archive">${c.puzzles.map((e, i) => {
      const size = `${e.w}×${e.mask.length / e.w}`;
      return row(e, i, e.title, e.title === `No. ${e.n}` ? size : `No. ${e.n} · ${size}`);
    }).join('')}</ol>
    ${c.notice ? `<p class="notice">${esc(c.notice)}</p>` : ''}
    ${colophon()}
  </div>`;
  bindChrome(app.querySelector('.home'));
}

// The reader's guide. Back returns to wherever you came from (a puzzle, a folder...), or the front page.
function renderHelp(back) {
  app.innerHTML = `
  <div class="home">
    ${topbar(back)}
    ${helpHtml()}
    ${colophon()}
  </div>`;
  const home = app.querySelector('.home');
  bindChrome(home);
  home.querySelector('.help-toc').addEventListener('click', (e) => {
    const id = e.target.closest('[data-jump]')?.dataset.jump;
    const sec = id && document.getElementById(`help-${id}`);
    if (!sec) return;
    sec.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'start' });
    sec.querySelector('h2').focus({ preventScroll: true });
  });
}

// The account page and the privacy page share the reader's-guide layout.
function renderAccount(back) {
  app.innerHTML = `<div class="home">${topbar(back)}<div class="account"></div>${colophon()}</div>`;
  bindChrome(app.querySelector('.home'));
  mountAccount(app.querySelector('.account'), { daily: index.filter((e) => !e.theme && !e.kind && e.date <= today).at(-1)?.id });
}
function renderPrivacy(back) {
  app.innerHTML = `<div class="home">${topbar(back)}${privacyHtml()}${colophon()}</div>`;
  bindChrome(app.querySelector('.home'));
}

function renderHome(tab = 'today') {
  const d = longDate(today);
  const daily = index.filter((e) => !e.theme && !e.kind && e.date <= today);
  const todays = daily[daily.length - 1];
  const stella = index.find((e) => e.kind === 'stella' && e.date === today); // earlier ones live in the archive
  // The archive: every earlier daily and Stella, newest first.
  const past = index.filter((e) => !e.theme && e.date <= today && e !== todays && e !== stella).reverse();
  const themed = index.filter((e) => e.theme && e.date <= today).reverse();
  const st = stats(index, today);
  const issue = Math.round((new Date(`${today}T12:00`) - new Date(`${LAUNCH}T12:00`)) / 864e5) + 1;
  const dated = (e, i) => { const dd = longDate(e.date); return row(e, i, e.theme ? e.title : dd.monthDay, e.theme ? `Themed · ${dd.short}` : e.kind === 'stella' ? `Stella · ${dd.weekday}` : dd.weekday); };
  const lead = (e, label, heading, cls = '') => {
    const s = status(e);
    return `
    <section class="lead${cls}" aria-labelledby="lead-${e.id}">
      <a class="lead-link" href="#/play/${e.id}">
        <div>
          <span class="label">${label}</span>
          <h2 id="lead-${e.id}">${heading}</h2>
          <p class="meta">${e.w}×${e.mask.length / e.w}${s.p ? ` · ${s.text}` : ` · ${[...e.mask].filter((c) => c !== '#').length} squares`}</p>
          <span class="btn">${s.action}</span>
        </div>
        ${thumb(e, s.p?.entries)}
      </a>
    </section>`;
  };

  app.innerHTML = `
  <div class="home">
    ${topbar()}
    <header class="masthead">
      <div class="dateline"><span class="label">Vol. I · No. ${issue}</span><span class="label"><span class="wide">${d.full}</span><span class="narrow">${d.short}</span></span><span class="label">No ads</span></div>
      <h1 class="nameplate">Cross<em>min</em></h1>
      <p class="motto">${esc(taglineFor(today))}</p>
    </header>
    <nav class="sections" aria-label="Sections">
      <a href="#/" ${tab === 'today' ? 'aria-current="page"' : ''}>Today</a>
      <a href="#/collections" ${tab === 'collections' ? 'aria-current="page"' : ''}>Collections</a>
    </nav>
    ${tab === 'collections' ? collectionsHtml() : `
    ${todays ? lead(todays, todays.date === today ? 'Today’s daily' : 'Latest daily', `${longDate(todays.date).weekday}’s puzzle`) : `<p class="empty-note">Today’s edition hasn’t been printed yet.</p>`}
    ${stella ? lead(stella, 'Today’s Stella · the big one', 'Stella', ' stella') : `<p class="empty-note">Today’s Stella is under construction. Check back soon.</p>`}
    <section class="record" aria-label="Your record">
      <div><span class="label">Solved</span><b>${st.solved}</b></div>
      <div><span class="label">Streak</span><b>${st.streak} ${st.streak === 1 ? 'day' : 'days'}</b></div>
      <div><span class="label">Best time</span><b>${st.best ? fmtTime(st.best) : '–'}</b></div>
    </section>
    <section class="almanac" hidden aria-label="Your star charts"><div class="section-head"><h2>The almanac</h2><span class="label">Your star charts</span></div><ol class="almanac-list"></ol></section>
    ${themed.length ? `<div class="section-head"><h2>Specials</h2><span class="label">Themed</span></div><ol class="archive">${themed.map(dated).join('')}</ol>` : ''}
    <div class="section-head"><h2>From the archive</h2><span class="label">${past.length} ${past.length === 1 ? 'puzzle' : 'puzzles'}</span></div>
    ${past.length ? `<ol class="archive">${past.map(dated).join('')}</ol>` : `<p class="empty-note">The archive starts tomorrow.</p>`}`}
    ${colophon()}
  </div>`;

  bindChrome(app.querySelector('.home'));
  if (tab === 'today') showConstellations([...index.filter((e) => e.date <= today), ...collections.flatMap((c) => c.puzzles)]);
}

// Every solved puzzle hangs its constellation in the night sky, and in paper mode it's printed in the almanac.
async function showConstellations(entries) {
  const almanac = app.querySelector('.almanac');
  const solved = entries.filter((e) => loadProgress(e.id, e.mask.length)?.solvedAt);
  const list = (await Promise.all(solved.map(async (e) => {
    const p = await getPuzzle(e.id).catch(() => null);
    if (!p) return null;
    const { featured, pts, edges } = starPoints(p);
    const prog = loadProgress(e.id, e.mask.length);
    return { id: e.id, p, pts, edges, n: p.w, at: prog.solvedAt, name: constellationName(featured.answer, usedHints(prog)) };
  }))).filter(Boolean).sort((a, b) => b.at - a.at); // most recently solved first
  if (!almanac?.isConnected) return; // the player left the front page while the puzzles loaded
  sky.setSaved(list);
  if (!list.length) return;
  almanac.querySelector('.almanac-list').innerHTML = list.map((c) => `<li><a href="#/play/${c.id}">${starChart(c.p)}<span>${esc(c.name)}</span><small>${esc(c.p.collection ? `${c.p.collection.title} ${c.p.collection.n}` : longDate(c.p.date).short)}</small></a></li>`).join('');
  almanac.hidden = false;
}

function aboutSheet() {
  openSheet(`
    <h2>About Crossmin</h2>
    <div class="about">
      <p>A daily crossword for me and my friends. No ads, no daily limits, and hints whenever you want them: a nudge, a letter, or the whole word.</p>
      <p><b>How to play.</b> Tap a square to start. Tap it again, or tap the clue, to switch between across and down. The light bulb opens the hints. When the grid is full, Check marks any wrong letters in red. <a href="#/help">Read the full guide</a></p>
      <p><b>Your sky.</b> Every puzzle you solve becomes a constellation named after its star answer: Major if you used no hints, Minor if you did. Your latest few hang in the night sky, and every one is kept as a star chart in the almanac on the front page.</p>
      <p><b>On your phone.</b> Crossmin can live on your home screen and open like an app, even offline. <button class="link" data-a="install">Show me how</button></p>
      <p><b>Copyright.</b> © 2026 Cosmin Secrier. All rights reserved. The code, puzzles, clues and artwork may not be copied or reused without permission. The <a href="https://github.com/cocsmin/crossmin">source</a> is public to read.</p>
      <p><b>Credits.</b> Grids are built with <a href="https://www.spreadthewordlist.com/">Spread the Wordlist</a> by Brooke Husic and Enrique Henestroza Anguiano (CC BY-NC-SA 4.0), with word frequencies from <a href="https://github.com/hermitdave/FrequencyWords">FrequencyWords</a> by Hermit Dave (CC BY-SA 4.0). Neither list is included in the site. Type is Newsreader (© The Newsreader Project Authors) for the nameplate and Libre Franklin (© The Libre Franklin Project Authors) for everything else, both under the SIL Open Font License 1.1. Sounds are made live in your browser, no recordings. <a href="https://github.com/cocsmin/crossmin/blob/main/CREDITS.md">Full credits</a>.</p>
      <p><b>Privacy.</b> Your progress is saved in this browser only. Nothing is tracked. Accounts are optional and store no email or password. <a href="#/privacy">The full privacy page</a></p>
      <p><b>Say hello.</b> Found a mistake, or have an idea? Email <a href="mailto:hello@crossmin.app?subject=Crossmin">hello@crossmin.app</a>.</p>
    </div>`, (dlg, close) => dlg.addEventListener('click', (e) => { if (e.target.closest('[data-a="install"]')) { close(); installSheet(); } }));
}

// Home-screen install. Chrome and Edge hand us a prompt; Safari needs steps, which differ by browser.
let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function installSteps() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (installed()) return { text: 'You’re already playing from your home screen.' };
  if (/FBAN|FBAV|Instagram|Snapchat|TikTok|LinkedInApp|Line\/|GSA\//.test(ua)) return { text: 'You opened Crossmin inside another app, which can’t add it to your home screen. Open the menu in this app and choose Open in browser (or copy the link into Safari or Chrome), then come back here.' };
  if (ios && /CriOS|FxiOS|EdgiOS/.test(ua)) return { steps: ['Tap the Share button (the square with an arrow) in the address bar.', 'Scroll down and tap <b>Add to Home Screen</b>. If it isn’t there, tap <b>More</b> first.', 'Tap <b>Add</b>.'] };
  if (ios) return { steps: ['Tap <b>•••</b> next to the address bar. On older iPhones, tap the Share button (the square with an arrow) at the bottom instead.', 'Tap <b>Share</b> if you see it, then scroll down and tap <b>Add to Home Screen</b>.', 'Leave <b>Open as Web App</b> on and tap <b>Add</b>.'], note: 'On iPhone the home-screen app keeps its own progress, separate from Safari.' };
  if (/SamsungBrowser/.test(ua)) return { steps: ['Tap the menu (three lines) at the bottom.', 'Tap <b>Add page to</b>, then <b>Home screen</b>.'] };
  if (/Android/.test(ua)) return { steps: ['Tap <b>⋮</b> at the top right of Chrome.', 'Tap <b>Add to Home screen</b> or <b>Install app</b>.', 'Tap <b>Install</b>.'] };
  return { steps: ['In Chrome or Edge, click the install icon at the right end of the address bar.', 'In Safari on a Mac, choose <b>File › Add to Dock</b>.'] };
}

function installSheet() {
  const { text, steps, note } = installSteps();
  openSheet(`
    <h2>Add Crossmin to your home screen</h2>
    <p class="sub">It opens full screen like an app and works offline.</p>
    ${installPrompt ? '<button class="btn" data-a="prompt">Install Crossmin</button>' : ''}
    ${text ? `<p class="about">${text}</p>` : `<ol class="steps">${steps.map((s) => `<li><span>${s}</span></li>`).join('')}</ol>`}
    ${note ? `<p class="note">${note}</p>` : ''}`, (dlg, close) => dlg.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-a="prompt"]') || !installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    close();
  }));
}

let routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  const hash = location.hash;
  // A friend's invite link (#/friend/<code>): remember it for this tab, then open the account page to accept.
  const inv = hash.match(/^#\/friend\/([0-9A-Za-z]{12})$/);
  if (inv) { sessionStorage.setItem('crossmin:invite', inv[1]); return void location.replace('#/account'); }
  // A friend's challenge link (#/play/<id>?c=...): keep their result, then open the puzzle at its plain address.
  const ch = hash.match(/^#\/play\/([\w-]+)\?c=([\w-]+)$/);
  if (ch) {
    const c = decodeChallenge(ch[2]);
    // Your own link opened on your own phone isn't a rival.
    const real = index.some((e) => e.id === ch[1]) || collections.some((x) => x.puzzles.some((e) => e.id === ch[1]));
    if (c && real && !(settings.name && c.name === settings.name)) { saveChallenge(ch[1], c); freshChallenge = { id: ch[1], ...c }; }
    return void location.replace(`#/play/${ch[1]}`);
  }
  const m = hash.match(/^#\/play\/([\w-]+)$/);
  const col = hash.match(/^#\/c\/([\w-]+)$/) && collections.find((c) => c.slug === hash.slice(4));
  const cat = hash.match(/^#\/cat\/([\w-]+)$/) && folders.find((f) => f.slug === hash.slice(6));
  const toPlay = !!m;
  let puzzle = null, nav = { back: '#/' };
  if (toPlay) {
    // Dated puzzles stay locked until their day.
    const locked = index.find((e) => e.id === m[1] && e.date > today);
    if (locked) { toast(`That one comes out on ${longDate(locked.date).monthDay}. No peeking!`); return void location.replace('#/'); }
    puzzle = await getPuzzle(m[1]).catch(() => null);
    if (seq !== routeSeq) return; // a newer tap won while this puzzle was loading
    if (!puzzle) {
      toast(navigator.onLine ? 'Couldn’t open that puzzle.' : 'You’re offline, and that puzzle isn’t saved on this device yet.');
      return void location.replace('#/');
    }
    const c = puzzle.collection && collections.find((x) => x.slug === puzzle.collection.slug);
    if (c) nav = { back: `#/c/${c.slug}`, next: c.puzzles[c.puzzles.findIndex((e) => e.id === puzzle.id) + 1]?.id };
    if (freshChallenge?.id === puzzle.id) nav.challenge = freshChallenge;
    freshChallenge = null;
  }
  // Redirects replace the bad entry, so Back doesn't bounce straight into them again.
  if ((hash.startsWith('#/c/') && !col) || (hash.startsWith('#/cat/') && !cat)) return void location.replace('#/collections');
  // A series with its own look (Gilmore Grids) wears it on its page and on its puzzles.
  const skin = (toPlay ? collections.find((x) => x.slug === puzzle.collection?.slug) : col)?.skin;
  const render = () => {
    cleanup?.();
    cleanup = null;
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    sky.setSaved([]); // constellations belong to the front page; renderHome puts them back
    setSkin(skin);
    kawaii(skin === 'kawaii');
    if (toPlay) cleanup = renderPlay(app, puzzle, nav);
    else if (col) renderCollection(col);
    else if (cat) renderCategory(cat);
    else if (hash === '#/help') renderHelp(helpBack);
    else if (hash === '#/account') renderAccount(helpBack);
    else if (hash === '#/privacy') renderPrivacy(helpBack);
    else renderHome(hash === '#/collections' ? 'collections' : 'today');
    scrollTo(0, 0);
    onScroll();
  };
  const root = document.documentElement;
  // Page turns forward going deeper (Collections → folder → series → puzzle) and back on the way up.
  const page = ['#/help', '#/account', '#/privacy'].includes(hash);
  const depth = toPlay ? 3 : col ? 2 : cat || page ? 1 : 0;
  if (!page) helpBack = /^#\/(play|c|cat)\/[\w-]+$|^#\/collections$/.test(hash) ? hash : '#/';
  root.classList.toggle('back', depth < lastDepth || (depth === 0 && hash !== '#/collections'));
  lastDepth = depth;
  if (!document.startViewTransition || reduce.matches || document.hidden || !app.childElementCount) return render();
  if ((root.dataset.skin ?? '') === (skin ?? '')) return void document.startViewTransition(render).ready.catch(() => {});
  // Into or out of a skin: a fade would blend the two palettes into mud, so the new look blooms open
  // from your tap instead, and on the way out the old one closes back into it.
  const leaving = !skin;
  const tap = lastTap && performance.now() - lastTap.t < 1500 ? lastTap : { x: innerWidth / 2, y: innerHeight / 2 };
  const r = Math.hypot(Math.max(tap.x, innerWidth - tap.x), Math.max(tap.y, innerHeight - tap.y));
  const frames = [`circle(0px at ${tap.x}px ${tap.y}px)`, `circle(${r}px at ${tap.x}px ${tap.y}px)`];
  if (leaving) frames.reverse();
  root.classList.add('skin-tx');
  root.classList.toggle('skin-out', leaving);
  const t = (skinTx = document.startViewTransition(render));
  let clip;
  t.ready.then(() => (clip = root.animate({ clipPath: frames }, {
    duration: 720, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: `::view-transition-${leaving ? 'old' : 'new'}(root)`,
  })), () => {});
  // A quick second tap cuts this one short: stop its circle, and leave the classes to the newer skin change.
  t.finished.catch(() => {}).finally(() => {
    clip?.cancel();
    if (skinTx === t) root.classList.remove('skin-tx', 'skin-out');
  });
}
let skinTx = null, lastTap = null, lastDepth = 0, freshChallenge = null, helpBack = '#/';
addEventListener('pointerdown', (e) => (lastTap = { x: e.clientX, y: e.clientY, t: performance.now() }), { capture: true, passive: true });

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
let updateReady = false;
addEventListener('hashchange', () => {
  if (!updateReady || location.hash.startsWith('#/play/')) return route();
  cleanup?.(); // leaving a puzzle: save it before reloading into the new version
  location.reload();
});

async function loadLists() {
  index = await (await fetch('puzzles/index.json', { cache: 'no-cache' })).json();
  collections = await fetch('puzzles/collections.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  folders = await fetch('puzzles/categories.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  // An old cached list without folders still shows every series, in one folder.
  if (!folders.length && collections.length) folders = [{ slug: 'all', name: 'All series', series: collections.map((c) => c.slug) }];
}

// A home-screen app can stay open for days. Coming back on a new day reloads the lists and shows the new puzzle.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || todayNow() === today) return;
  today = todayNow();
  await loadLists().catch(() => {});
  if (!location.hash.startsWith('#/play/')) route();
});

(async () => {
  try {
    await loadLists();
  } catch {
    app.innerHTML = '<p class="empty-note" style="padding:40px">Couldn’t load the puzzles. Check your connection and refresh.</p>';
    return;
  }
  syncSky();
  route();
  // Signed in: bring in saves from your other devices, then redraw lists if anything changed (never mid-puzzle).
  onSyncChange(() => { if (!location.hash.startsWith('#/play/')) route(); });
  syncNow();
  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    // The cache answers first, so an update lands one visit late. When a newer version takes over, reload into it,
    // but never mid-puzzle: there it waits until you go back to a list. (No old worker = first visit: nothing to do.)
    const hadWorker = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadWorker || updateReady) return;
      updateReady = true;
      if (!location.hash.startsWith('#/play/')) location.reload();
    });
    navigator.serviceWorker.register('sw.js');
  }
})();
