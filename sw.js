// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Offline support. Puzzle lists: network first, so new puzzles show up.
// Everything else: stale-while-revalidate, so code updates land on the next visit without a version bump.
const VERSION = 'crossmin-v35';
const SHELL = [
  './', 'css/style.css', 'manifest.webmanifest',
  'js/main.js', 'js/play.js', 'js/game.js', 'js/store.js', 'js/sky.js', 'js/ui.js', 'js/sound.js', 'js/kawaii.js', 'js/challenge.js', 'js/help.js', 'js/account.js', 'js/privacy.js', 'js/progress.js', 'js/sync.js', 'js/taglines.js',
  'fonts/newsreader.woff2', 'fonts/newsreader-italic.woff2', 'fonts/librefranklin.woff2', 'fonts/librefranklin-italic.woff2',
  'icons/icon.svg', 'icons/icon-192.png',
  'puzzles/index.json', 'puzzles/collections.json', 'puzzles/categories.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(async (c) => {
    await c.addAll(SHELL);
    // Every puzzle too (a few KB each), so the archive and the days ahead open offline.
    try {
      const [index, series] = await Promise.all(['puzzles/index.json', 'puzzles/collections.json'].map((u) => c.match(u).then((r) => r.json())));
      const ids = [...index.map((p) => p.id), ...series.flatMap((s) => s.puzzles.map((p) => p.id))];
      await Promise.all(ids.map((id) => c.add(`puzzles/${id}.ipuz`).catch(() => {})));
    } catch {}
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Account requests always go to the server, never into the cache.
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const keep = (res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); } return res; };
  if (/\/puzzles\/(index|collections|categories)\.json$/.test(url.pathname)) {
    e.respondWith(fetch(e.request).then(keep)
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  // Everything else: answer from cache at once, refresh it in the background for next time.
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => {
    const net = fetch(e.request).then(keep);
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
