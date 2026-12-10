// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Keeps your puzzle saves in your account while you're signed in, so progress and streaks follow you between devices.
// Signed out, this does nothing and nothing leaves the device. Merging uses js/progress.js, the same rule as the server.
import { cleanSave, better, sameSave } from './progress.js';
import { allSaves, putSave } from './store.js';

const FLAG = 'crossmin:account'; // "1" while signed in on this device (the session cookie itself is unreadable to scripts)
const BATCH = 50;
export const isSignedIn = () => localStorage.getItem(FLAG) === '1';
export const setSignedIn = (on) => (on ? localStorage.setItem(FLAG, '1') : localStorage.removeItem(FLAG));

let onChange = null, pulling = null, timer = null, lastPull = 0;
const dirty = new Set();
// Called when a pull brought in newer saves, so the current page can redraw.
export const onSyncChange = (fn) => { onChange = fn; };

async function call(path, body) {
  const res = await fetch(`/api/${path}`, body === undefined ? { credentials: 'same-origin' }
    : { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (res.status === 401) { setSignedIn(false); throw new Error('signed out'); }
  if (!res.ok) throw new Error('sync failed');
  return res.json();
}

// Send saves up in batches; adopt any copy the server says is better. Returns true if anything here changed.
async function push(saves) {
  let changed = false;
  const ids = Object.keys(saves);
  for (let i = 0; i < ids.length; i += BATCH) {
    const res = await call('progress', { items: Object.fromEntries(ids.slice(i, i + BATCH).map((id) => [id, saves[id]])) });
    for (const [id, s] of Object.entries(res.items ?? {})) {
      const c = cleanSave(s);
      if (c) { putSave(id, c); changed = true; }
    }
  }
  return changed;
}

// Full sync: pull everything, keep the better copy of each puzzle on both sides.
export function syncNow() {
  if (!isSignedIn() || !navigator.onLine) return Promise.resolve(false);
  return (pulling ??= (async () => {
    try {
      const remote = (await call('progress')).items ?? {};
      lastPull = Date.now();
      const local = allSaves(), up = {};
      let changed = false;
      for (const id of new Set([...Object.keys(remote), ...Object.keys(local)])) {
        const r = cleanSave(remote[id]), l = local[id] ?? null;
        const keep = better(l, r);
        if (keep === r && !sameSave(r, l)) { putSave(id, r); changed = true; }
        else if (keep === l && !sameSave(l, r)) up[id] = l;
      }
      if (await push(up)) changed = true;
      dirty.clear();
      if (changed) onChange?.();
      return changed;
    } catch {
      return false;
    } finally {
      pulling = null;
    }
  })());
}

// Just the saves changed on this device since the last push.
export async function pushDirty() {
  clearTimeout(timer);
  timer = null;
  if (!dirty.size || !isSignedIn() || !navigator.onLine) return;
  const ids = [...dirty];
  dirty.clear();
  const local = allSaves();
  try {
    await push(Object.fromEntries(ids.filter((id) => local[id]).map((id) => [id, local[id]])));
  } catch {
    ids.forEach((id) => dirty.add(id)); // try again next time
  }
}

// A save on this device: send it within 5 seconds of the first unsent change (the clock saves every 5 seconds
// while you play, so waiting for quiet would never send), or as soon as the page is hidden.
globalThis.addEventListener?.('crossmin:saved', (e) => {
  if (!isSignedIn()) return;
  dirty.add(e.detail);
  timer ??= setTimeout(pushDirty, 5000);
});
globalThis.document?.addEventListener('visibilitychange', () => {
  if (document.hidden) pushDirty();
  else if (Date.now() - lastPull > 60e3) syncNow();
});
globalThis.addEventListener?.('online', () => syncNow());
