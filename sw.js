// Copyright (c) 2026 Cosmin Secrier. All rights reserved.
// Crossmin moved to crossmin.app. This replaces the old offline worker on cocsmin.github.io:
// it wipes the cached app, removes itself and reloads open tabs, so they show the "moved" page.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
  })());
});
