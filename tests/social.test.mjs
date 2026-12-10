// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Progress sync and friends, against the real Worker code and a real SQLite database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSave, better, summary } from '../js/progress.js';
import { browser, newEnv, register, makeDevice } from './helpers/api.mjs';

const save = (over = {}) => ({ entries: ['A', 'B', '', 'D'], revealed: [false, true, false, false], wrong: [false, false, false, false], nudged: [], hints: { nudges: 1, letters: 1, words: 0 }, elapsed: 65400, solvedAt: null, updated: 1000, ...over });

test('merging: a solve beats no solve, the first solve wins, otherwise the newest copy', () => {
  const a = cleanSave(save({ updated: 5 })), b = cleanSave(save({ updated: 9 }));
  assert.equal(better(a, b), b);
  const solvedLate = cleanSave(save({ solvedAt: 300 })), solvedEarly = cleanSave(save({ solvedAt: 200, updated: 1 }));
  assert.equal(better(b, solvedLate), solvedLate);
  assert.equal(better(solvedLate, solvedEarly), solvedEarly);
  assert.equal(better(null, a), a);
  assert.deepEqual(summary(solvedEarly), { secs: 65, hints: 2 }, 'nudges + revealed squares, whole seconds');
  assert.equal(cleanSave({ entries: ['a'] }), null, 'lowercase is not a valid entry');
  assert.equal(cleanSave({ entries: Array(401).fill('') }), null, 'too big');
  assert.equal(cleanSave({ ...save(), evil: '<script>' }).evil, undefined, 'unknown fields are dropped');
});

test('sync: saves go up, merge on the server, and a second device gets them', async () => {
  const env = newEnv(), phone = browser(env), dev = await makeDevice();
  await register(phone, dev);
  assert.equal((await browser(env).call('GET', '/api/progress')).status, 401);
  const up = await phone.call('POST', '/api/progress', { items: { '2026-12-10': save({ updated: 10 }), 'bad id!': save(), '2026-12-09': { entries: 'nope' } } });
  assert.equal(up.status, 200);
  assert.deepEqual(up.body.items, {}, 'nothing newer on the server yet');
  let all = (await phone.call('GET', '/api/progress')).body.items;
  assert.deepEqual(Object.keys(all), ['2026-12-10'], 'invalid ids and saves are skipped');
  // Laptop: an older unsolved copy loses; the server tells it which copy to keep.
  const laptop = browser(env); laptop.cookie = phone.cookie;
  const older = await laptop.call('POST', '/api/progress', { items: { '2026-12-10': save({ updated: 5, entries: ['X', '', '', ''] }) } });
  assert.equal(older.body.items['2026-12-10'].updated, 10);
  // A solve wins over anything unsolved, and the friends' summary columns fill in.
  await laptop.call('POST', '/api/progress', { items: { '2026-12-10': save({ solvedAt: 2000, updated: 3 }) } });
  all = (await phone.call('GET', '/api/progress')).body.items;
  assert.equal(all['2026-12-10'].solvedAt, 2000);
  const row = env.DB.raw.prepare('SELECT secs, hints FROM progress').get();
  assert.deepEqual({ ...row }, { secs: 65, hints: 2 });
  // Limits: batch size, clock sanity, odd shapes.
  const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`p-${i}`, save()]));
  assert.equal((await phone.call('POST', '/api/progress', { items: many })).status, 400);
  assert.equal((await phone.call('POST', '/api/progress', { items: { x: save({ updated: Date.now() + 9e9 }) } })).status, 400);
  assert.equal((await phone.call('POST', '/api/progress', { items: [] })).status, 400);
  assert.equal((await phone.call('POST', '/api/progress', { items: 'x' })).status, 400);
});

test('friends: invite link, both ways, results only among friends, remove, and gone on delete', async () => {
  const env = newEnv();
  const ana = browser(env), ben = browser(env), eve = browser(env);
  await register(ana, await makeDevice(), 'Ana');
  await register(ben, await makeDevice(), 'Ben');
  await register(eve, await makeDevice(), 'Eve');
  const { code, friends } = (await ana.call('GET', '/api/friends')).body;
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{12}$/);
  assert.deepEqual(friends, []);
  assert.equal((await ana.call('GET', '/api/friends')).body.code, code, 'the same link until you renew it');
  // Signed out, the page can still say who invited you.
  assert.equal((await browser(env).call('POST', '/api/friends/invite', { code })).body.name, 'Ana');
  assert.equal((await browser(env).call('POST', '/api/friends/invite', { code: 'ZZZZZZZZZZZZ' })).status, 404);
  assert.equal((await browser(env).call('POST', '/api/friends/invite', { code: '<x>' })).status, 400);
  assert.equal((await browser(env).call('POST', '/api/friends/add', { code })).status, 401);
  assert.equal((await ana.call('POST', '/api/friends/add', { code })).status, 400, 'not your own link');
  assert.equal((await ben.call('POST', '/api/friends/add', { code: code.toLowerCase() })).body.friend.name, 'Ana');
  assert.equal((await ben.call('POST', '/api/friends/add', { code })).status, 200, 'adding twice is harmless');
  assert.deepEqual((await ana.call('GET', '/api/friends')).body.friends.map((f) => f.name), ['Ben'], 'both ways');
  // Results: Ana and Ben see each other; Eve (not a friend) sees only herself.
  const solved = (secs, hints) => save({ solvedAt: 5000, elapsed: secs * 1000 + 300, revealed: [false, false, false, false], hints: { nudges: hints, letters: 0, words: 0 } });
  await ana.call('POST', '/api/progress', { items: { daily: solved(80, 0) } });
  await ben.call('POST', '/api/progress', { items: { daily: solved(60, 2) } });
  await eve.call('POST', '/api/progress', { items: { daily: solved(10, 0) } });
  const seen = (await ana.call('POST', '/api/friends/results', { puzzle: 'daily' })).body.results;
  assert.deepEqual(seen, [{ name: 'Ben', secs: 60, hints: 2, me: false }, { name: 'Ana', secs: 80, hints: 0, me: true }]);
  assert.ok(!JSON.stringify(seen).includes('entries'), 'never the letters');
  assert.deepEqual((await eve.call('POST', '/api/friends/results', { puzzle: 'daily' })).body.results.map((r) => r.name), ['Eve']);
  // Renewing the link kills the old one.
  const fresh = (await ana.call('POST', '/api/friends/code', {})).body.code;
  assert.notEqual(fresh, code);
  assert.equal((await eve.call('POST', '/api/friends/add', { code })).status, 404);
  // Remove works both ways.
  const benId = (await ana.call('GET', '/api/friends')).body.friends[0].id;
  assert.equal((await ana.call('POST', '/api/friends/remove', { id: 'nope' })).status, 400);
  await ana.call('POST', '/api/friends/remove', { id: benId });
  assert.deepEqual((await ben.call('GET', '/api/friends')).body.friends, []);
  // Export carries progress and friends; delete removes every trace, including from friends' lists.
  await eve.call('POST', '/api/friends/add', { code: fresh });
  const ex = (await ana.call('GET', '/api/export')).body;
  assert.equal(ex.progress[0].puzzle, 'daily');
  assert.deepEqual(ex.friends.map((f) => f.name), ['Eve']);
  assert.equal(ex.inviteCode.code, fresh);
  await ana.call('POST', '/api/delete', {});
  assert.deepEqual((await eve.call('GET', '/api/friends')).body.friends, []);
  const db = env.DB.raw;
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM progress p JOIN users u ON u.id = p.user_id WHERE u.name = 'Ana'").get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM friend_codes WHERE code = ?').get(fresh).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM progress').get().n, 2, 'only Ben and Eve keep their saves');
});
