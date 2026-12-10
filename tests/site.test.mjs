// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the security policy allows the inline theme script, and only it', () => {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = crypto.createHash('sha256').update(script).digest('base64');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(csp.includes(`'sha256-${hash}'`), 'update the sha256 in the CSP after editing the inline script');
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(csp));
  assert.equal(html.match(/<script>/g).length, 1);
});

test('every file the offline cache needs exists', () => {
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const shell = sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1)).filter((f) => f !== './');
  for (const f of shell) assert.ok(fs.existsSync(new URL(`../${f}`, import.meta.url)), `${f} is missing`);
});

test('collection folders: every listed series sits in exactly one folder, unlisted ones in none, and empty folders say what is coming', () => {
  const read = (f) => JSON.parse(fs.readFileSync(new URL(`../puzzles/${f}`, import.meta.url)));
  const folders = read('categories.json'), series = read('collections.json');
  // Unlisted series (playable by link only) must be in no folder; every other series in exactly one.
  for (const c of series) assert.equal(folders.filter((f) => f.series.includes(c.slug)).length, c.unlisted ? 0 : 1, `${c.slug} is in the wrong number of folders`);
  assert.equal(new Set(folders.map((f) => f.slug)).size, folders.length, 'folder slugs are unique');
  for (const f of folders) {
    assert.match(f.slug, /^[\w-]+$/, 'folder slugs fit the #/cat/<slug> route');
    if (!f.series.length) assert.ok(f.soon, `${f.name} is empty, so it needs a "soon" message`);
  }
});

test('challenge links: round trip, and anything odd in a link is rejected or cleaned', async () => {
  const { encodeChallenge, decodeChallenge } = await import('../js/challenge.js');
  const c = encodeChallenge({ name: 'Ana 🐱', secs: 134, hints: 2 });
  assert.match(c, /^[\w-]+$/, 'safe to put in a URL');
  assert.deepEqual(decodeChallenge(c), { name: 'Ana 🐱', secs: 134, hints: 2 });
  assert.equal(decodeChallenge(encodeChallenge({ name: '', secs: 5, hints: 0 })).name, 'A friend');
  assert.equal(decodeChallenge(encodeChallenge({ name: 'x'.repeat(80) + '\u0007', secs: 5, hints: 0 })).name.length, 24);
  for (const bad of ['', 'not base64!', 'e30', encodeChallenge({ name: 'a', secs: -3, hints: 0 }), encodeChallenge({ name: 'a', secs: 9, hints: 1.5 }), 'a'.repeat(400)]) {
    assert.equal(decodeChallenge(bad), null, bad);
  }
});

test('names: invisible and text-direction characters are stripped, and only text counts as a name', async () => {
  const { cleanName, decodeChallenge } = await import('../js/challenge.js');
  assert.equal(cleanName('‮evil‬ name​'), 'evil name');
  assert.equal(cleanName({ a: 1 }), '');
  assert.equal(cleanName(42), '');
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  assert.equal(decodeChallenge(enc({ v: 1, n: { a: 1 }, t: 30, h: 0 })).name, 'A friend');
  assert.equal(decodeChallenge(enc({ v: 1, n: '‮abc', t: 30, h: 0 })).name, 'abc');
});

test('security headers: no framing, no sniffing, HTTPS only', () => {
  const h = fs.readFileSync(new URL('../_headers', import.meta.url), 'utf8');
  for (const want of ["frame-ancestors 'none'", 'X-Frame-Options: DENY', 'X-Content-Type-Options: nosniff', 'Strict-Transport-Security', 'Referrer-Policy']) assert.ok(h.includes(want), want);
});
