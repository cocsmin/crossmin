// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The kawaii look one series wears (data-skin="kawaii"): our own cat, Mochi, with a :3 mouth, a tiny witch hat
// and a coffee mug; a few slow sparkles drifting up the page; a sparkle trail behind the mouse; hearts and paws on a solve.
// Everything here is drawn in code: no images, no character from anywhere else.
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

const PLUM = '#6b3552';
export const mochi = (cls = '') => `<svg class="mochi ${cls}" viewBox="0 -10 140 134" aria-hidden="true">
  <path class="tail" d="M112 100 C 134 96 138 70 124 60" fill="none" stroke="${PLUM}" stroke-width="13" stroke-linecap="round"/>
  <path class="tail" d="M112 100 C 134 96 138 70 124 60" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
  <path d="M24 58 L21 16 Q22 10 28 13 L62 33 Z" fill="#fff" stroke="${PLUM}" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M116 58 L119 16 Q118 10 112 13 L78 33 Z" fill="#fff" stroke="${PLUM}" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M110 46 L112 24 L91 36 Z" fill="#ffb3cf"/>
  <path d="M70 26 C104 26 122 44 122 70 C122 96 100 110 70 110 C40 110 18 96 18 70 C18 44 36 26 70 26 Z" fill="#fff" stroke="${PLUM}" stroke-width="3.5"/>
  <g class="hat">
    <path d="M27 37 L41 -3 Q44 -8 47 -2 L63 29 Z" fill="#c76b9c" stroke="${PLUM}" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M30 29 L60 23" stroke="#ffd1e3" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="45" cy="33" rx="27" ry="6" transform="rotate(-14 45 33)" fill="#c76b9c" stroke="${PLUM}" stroke-width="3.5"/>
    <path class="charm" d="M47 5 Q48 10 53 11 Q48 12 47 17 Q46 12 41 11 Q46 10 47 5 Z" fill="#ffd36b"/>
  </g>
  <ellipse cx="42" cy="83" rx="8.5" ry="4.5" fill="#ff9ec4" opacity=".55"/>
  <ellipse cx="98" cy="83" rx="8.5" ry="4.5" fill="#ff9ec4" opacity=".55"/>
  <g class="eyes" fill="${PLUM}"><ellipse cx="52" cy="70" rx="5" ry="6.5"/><ellipse cx="88" cy="70" rx="5" ry="6.5"/><circle cx="54" cy="67" r="1.7" fill="#fff"/><circle cx="90" cy="67" r="1.7" fill="#fff"/></g>
  <path d="M67 77 h6 l-3 3.2 z" fill="#ff8fb8" stroke="#ff8fb8" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M62 82 q4 5 8 0 q4 5 8 0" fill="none" stroke="${PLUM}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <g stroke="${PLUM}" stroke-width="2" stroke-linecap="round" opacity=".45"><path d="M30 78 L13 75 M30 85 L13 87 M110 78 L127 75 M110 85 L127 87"/></g>
  <path class="steam" d="M70 90 c-2.5 -4 -9 -1.5 -6 3 l6 5 l6 -5 c3 -4.5 -3.5 -7 -6 -3 z" fill="#ff8fb8"/>
  <rect x="56" y="97" width="28" height="22" rx="6" fill="#fff" stroke="${PLUM}" stroke-width="3.5"/>
  <path d="M84 102 q9 0 9 7 q0 7 -9 7" fill="none" stroke="${PLUM}" stroke-width="3.5"/>
  <ellipse cx="53" cy="108" rx="8" ry="6.5" fill="#fff" stroke="${PLUM}" stroke-width="3.5"/>
  <ellipse cx="87" cy="108" rx="8" ry="6.5" fill="#fff" stroke="${PLUM}" stroke-width="3.5"/>
</svg>`;

const PAW = '<svg viewBox="0 0 20 20" aria-hidden="true"><ellipse cx="10" cy="13.5" rx="5" ry="4.2"/><circle cx="4.3" cy="8" r="2.1"/><circle cx="8" cy="4.6" r="2.1"/><circle cx="12" cy="4.6" r="2.1"/><circle cx="15.7" cy="8" r="2.1"/></svg>';

let fx = null, bg = null, last = 0; // fx: bursts and trails in front of the page; bg: drifting sparkles behind it

// Turns the series' ambient effects on or off (called on every route change).
export function kawaii(on) {
  if (on === !!fx) return;
  if (!on) {
    fx.remove();
    bg.remove();
    fx = bg = null;
    removeEventListener('pointermove', trail);
    return;
  }
  fx = document.createElement('div');
  fx.className = 'kawaii-fx';
  bg = document.createElement('div');
  bg.className = 'kawaii-bg';
  for (const el of [fx, bg]) el.setAttribute('aria-hidden', 'true');
  // A handful of slow sparkles and hearts drifting up behind the page.
  bg.innerHTML = Array.from({ length: 12 }, (_, i) => `<i style="--x:${(i * 37 + 7) % 100}%;--d:${11 + ((i * 7) % 9)}s;--delay:-${(i * 5) % 17}s;--s:${(0.7 + ((i * 3) % 5) / 7).toFixed(2)}">${'⋆♡✧'[i % 3]}</i>`).join('');
  document.body.append(bg, fx);
  addEventListener('pointermove', trail, { passive: true });
}

function spawn(x, y, html, cls) {
  if (!fx || reduce.matches) return;
  const s = document.createElement('b');
  s.className = cls;
  s.innerHTML = html;
  s.style.cssText = `left:${x}px;top:${y}px;--dx:${((Math.random() - 0.5) * 90).toFixed(0)}px;--dy:${(-40 - Math.random() * 90).toFixed(0)}px;--r:${((Math.random() - 0.5) * 70).toFixed(0)}deg`;
  fx.append(s);
  s.addEventListener('animationend', () => s.remove());
}

// Magical-girl sparkle trail, mouse only (on a phone it would just follow your thumb around the keyboard).
function trail(e) {
  if (e.pointerType !== 'mouse') return;
  const now = performance.now();
  if (now - last < 50) return;
  last = now;
  spawn(e.clientX, e.clientY, Math.random() < 0.5 ? '⋆' : '✧', 'spark');
}

// Hearts, paws and sparkles from a solved grid.
export function burst(el) {
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 26; i++) spawn(r.left + Math.random() * r.width, r.top + Math.random() * r.height, ['♡', PAW, '⋆', '♡', PAW][i % 5], 'burst');
}
