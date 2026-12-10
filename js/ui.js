// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Small shared UI pieces: icons, bottom sheets, toast, dates, theme switching.
import { settings, saveSettings } from './store.js';

const PATHS = {
  back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  more: '<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  bulb: '<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V16h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  share: '<path d="M12 3v12M7.5 7.5L12 3l4.5 4.5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  del: '<path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7zM13 9.5l5 5M18 9.5l-5 5"/>',
  swap: '<path d="M7 4v16M3.5 7.5L7 4l3.5 3.5M17 20V4M13.5 16.5L17 20l3.5-3.5"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .9-1 1.6v.6"/><circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function longDate(iso) {
  const d = new Date(`${iso}T12:00:00`);
  const f = (o) => d.toLocaleDateString('en-US', o);
  return { weekday: f({ weekday: 'long' }), monthDay: f({ month: 'long', day: 'numeric' }), short: f({ weekday: 'short', month: 'short', day: 'numeric' }), full: f({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) };
}

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  // Already showing: a small bump says the message changed, instead of the text just swapping.
  if (el.classList.contains('show') && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ scale: 0.94 }, { scale: 1 }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// Bottom sheet built on <dialog>: focus trap, Escape and backdrop close come for free. Swipe down to dismiss.
export function openSheet(html, bind) {
  document.querySelectorAll('dialog.sheet[open]').forEach((d) => d.close()); // one sheet at a time
  const opened = performance.now();
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  // Focus lands on the sheet itself, not its first button, so nothing looks selected when it opens.
  dlg.innerHTML = `<div class="sheet-body" tabindex="-1" autofocus><div class="sheet-grab" aria-hidden="true"></div>${html}</div>`;
  document.getElementById('sheet-root').append(dlg);
  // Slide away, then close. CSS alone can't animate a closing dialog in Safari (no `overlay` support), so the sheet
  // leaves with a class and closes for real once the slide ends (or after 450ms if no transition runs).
  const close = () => {
    if (!dlg.open || dlg.classList.contains('closing')) return;
    dlg.classList.add('closing');
    const done = () => { clearTimeout(t); dlg.classList.remove('closing'); if (dlg.open) dlg.close(); };
    const t = setTimeout(done, 450);
    dlg.addEventListener('transitionend', (e) => { if (e.target === dlg && e.propertyName === 'translate') done(); });
  };
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); // Escape slides it away too
  dlg.addEventListener('close', () => setTimeout(() => dlg.remove(), 400));
  // Backdrop tap closes, but not the second half of a double tap that opened it.
  dlg.addEventListener('click', (e) => { if (e.target === dlg && performance.now() - opened > 400) close(); });

  // Swipe down to close, like a phone's own sheets: pull from anywhere while the sheet is scrolled to the top.
  // Touch events, not pointer events: the browser cancels a pointer drag as soon as it thinks you're scrolling.
  let y0 = null, dy = 0, t0 = 0, dragging = false;
  const begin = (y) => { y0 = y; dy = 0; t0 = performance.now(); dragging = false; };
  const move = (y, e) => {
    if (y0 === null) return;
    dy = y - y0;
    if (!dragging) {
      if (dy < -6 || dlg.scrollTop > 0) return void (y0 = null); // scrolling the content: leave it alone
      if (dy < 8) return;
      dragging = true;
      dlg.classList.add('dragging');
    }
    if (e.cancelable) e.preventDefault();
    dlg.style.translate = `0 ${Math.max(0, dy)}px`;
  };
  const end = () => {
    if (y0 === null) return;
    y0 = null;
    if (!dragging) return;
    dragging = false;
    dlg.classList.remove('dragging');
    dlg.style.translate = ''; // it slides home, or out from where your finger let go
    const flick = dy > 30 && dy / (performance.now() - t0) > 0.5;
    if (flick || dy > Math.min(120, dlg.offsetHeight * 0.3)) close();
  };
  dlg.addEventListener('touchstart', (e) => { if (e.touches.length === 1) begin(e.touches[0].clientY); else y0 = null; }, { passive: true });
  dlg.addEventListener('touchmove', (e) => move(e.touches[0].clientY, e), { passive: false });
  dlg.addEventListener('touchend', end);
  dlg.addEventListener('touchcancel', end);
  // With a mouse, drag the grab bar.
  dlg.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.clientY - dlg.getBoundingClientRect().top > 44) return;
    begin(e.clientY);
    dlg.setPointerCapture(e.pointerId);
  });
  dlg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') move(e.clientY, e); });
  dlg.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') end(); });

  bind?.(dlg, close);
  dlg.showModal();
  dlg.querySelector('.sheet-body').focus({ preventScroll: true });
  return close;
}

// A series can wear its own look (data-skin). Skins are light, so they always sit on the paper theme.
const resolveTheme = () => (document.documentElement.dataset.skin ? 'paper'
  : settings.theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'paper' : 'night') : settings.theme);
const themeColor = () => (document.documentElement.dataset.skin ? '#fff0f6' : document.documentElement.dataset.theme === 'paper' ? '#ece7dc' : '#0a1024');

export function setSkin(skin) {
  const root = document.documentElement;
  if ((root.dataset.skin ?? '') === (skin ?? '')) return;
  if (skin) root.dataset.skin = skin; else delete root.dataset.skin;
  applyTheme();
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => (m.content = themeColor()));
}

// Theme switch sweeps across the screen from the button you pressed, like a flashlight.
export function applyTheme(origin) {
  const next = resolveTheme();
  const root = document.documentElement;
  if (root.dataset.theme === next) return;
  const set = () => {
    root.dataset.theme = next;
    document.querySelectorAll('meta[name=theme-color]').forEach((m) => (m.content = themeColor()));
    dispatchEvent(new Event('themechange'));
  };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches || !origin || document.hidden) return set();
  const r = origin.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-tx');
  const t = document.startViewTransition(set);
  t.ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
    { duration: 650, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
  ), () => {});
  t.finished.catch(() => {}).finally(() => root.classList.remove('theme-tx'));
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => settings.theme === 'auto' && applyTheme());

const TOGGLES = [
  ['autocheck', 'Autocheck', 'Mark wrong letters as you type'],
  ['skipFilled', 'Skip filled squares', 'Jump over letters you already have'],
  ['timer', 'Show timer', 'It keeps counting either way'],
  ['sound', 'Sounds', 'Soft clicks and chimes, made in the browser'],
  ['haptics', 'Haptics', 'A tiny buzz on key presses, where the phone allows'],
];

export const settingsHtml = () => `
  <div class="menu-group"><span class="label">Look</span><div class="seg">${['paper', 'night', 'auto']
    .map((t) => `<button data-theme-pick="${t}" aria-pressed="${settings.theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
  <label class="toggle name-row"><span>Your name<small>Shown to friends on your challenge links</small></span><input class="name-input" data-name maxlength="24" autocomplete="nickname" placeholder="A friend" value="${esc(settings.name)}"></label>
  ${TOGGLES.map(([k, title, sub]) => `<div class="toggle"><span>${title}<small>${sub}</small></span><button class="switch" role="switch" aria-checked="${settings[k]}" data-set="${k}" aria-label="${title}"></button></div>`).join('')}`;

// The name field saves as you type (it isn't a click, so settingsClick doesn't see it).
export function bindName(dlg) {
  dlg.addEventListener('input', (e) => {
    if (!e.target.matches('[data-name]')) return;
    settings.name = e.target.value.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, 24);
    saveSettings();
  });
}

// Handles clicks on the settings controls inside a sheet. Returns true if the click was a setting.
export function settingsClick(e, dlg, onChange) {
  const set = e.target.closest('[data-set]');
  const pick = e.target.closest('[data-theme-pick]');
  if (set) {
    settings[set.dataset.set] = !settings[set.dataset.set];
    set.ariaChecked = settings[set.dataset.set];
  } else if (pick) {
    settings.theme = pick.dataset.themePick;
    dlg.querySelectorAll('[data-theme-pick]').forEach((b) => (b.ariaPressed = b === pick));
    applyTheme(pick);
  } else return false;
  saveSettings();
  onChange?.();
  return true;
}
