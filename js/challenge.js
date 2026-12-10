// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Challenge links: your result rides inside the link (#/play/<id>?c=...), so a friend can race your time.
// Nothing goes to a server. A link is someone else's text: every field is checked and capped on the way in.
const KEY = 'crossmin:challenges';
const MAX_PER_PUZZLE = 10, MAX_PUZZLES = 60;

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// A display name: no control, invisible or text-direction characters (they can make a name display reversed or blank),
// at most 24 characters (counted whole, so an emoji is never cut in half). The server uses the same rule.
// Empty means "A friend".
export const cleanName = (s) => Array.from((typeof s === 'string' ? s : '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()).slice(0, 24).join('').trim();

// result: { name, secs, hints } -> the ?c= value
export const encodeChallenge = ({ name, secs, hints }) =>
  b64url(new TextEncoder().encode(JSON.stringify({ v: 1, n: cleanName(name), t: Math.round(secs), h: hints })));

// The ?c= value -> { name, secs, hints }, or null if it isn't a valid challenge.
export function decodeChallenge(str) {
  if (typeof str !== 'string' || !/^[\w-]{1,300}$/.test(str)) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(unb64url(str)));
    const secs = o?.t, hints = o?.h;
    if (o?.v !== 1 || !Number.isInteger(secs) || secs < 1 || secs > 7 * 86400 || !Number.isInteger(hints) || hints < 0 || hints > 999) return null;
    return { name: cleanName(o.n) || 'A friend', secs, hints };
  } catch {
    return null;
  }
}

const readAll = () => {
  try {
    const all = JSON.parse(localStorage.getItem(KEY));
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
};

// The challenges received for one puzzle, re-checked in case the saved copy was edited by hand.
export function challengesFor(id) {
  const list = readAll()[id];
  return Array.isArray(list) ? list.map((c) => c && decodeChallenge(encodeChallenge(c))).filter(Boolean) : [];
}

// Keeps a received challenge. The same friend sending a new time for the same puzzle replaces the old one.
export function saveChallenge(id, c) {
  const all = readAll();
  const list = challengesFor(id).filter((x) => x.name !== c.name);
  list.unshift(c);
  delete all[id];
  all[id] = list.slice(0, MAX_PER_PUZZLE); // re-added last, so the oldest puzzles drop first
  const ids = Object.keys(all);
  for (const old of ids.slice(0, Math.max(0, ids.length - MAX_PUZZLES))) delete all[old];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch {}
}
