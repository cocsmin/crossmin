// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Accounts end to end: the real Worker code, a real SQLite database (Node's built-in, standing in for D1),
// and a software passkey that signs like a phone does. Nothing is mocked in the security checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleApi, cleanup, newRecoveryCode, normalizeCode } from '../worker/index.js';
import { makeDevice } from './helpers/passkey.mjs';

const ORIGIN = 'https://crossmin.app';
const RP_ID = 'crossmin.app';

// ---- D1 stand-in ----
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of fs.readdirSync(new URL('../migrations/', import.meta.url)).sort()) db.exec(fs.readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of list) out.push(await s.all());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

// ---- a browser with a cookie jar ----
function browser(env) {
  let cookie = '';
  const call = async (method, path, body, { origin = ORIGIN, type = 'application/json' } = {}) => {
    const headers = { cookie };
    if (method !== 'GET') { headers.origin = origin; headers['content-type'] = type; }
    const res = await handleApi(new Request(`${ORIGIN}${path}`, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }), env);
    const set = res.headers.get('set-cookie');
    if (set) {
      assert.match(set, /^__Host-cm_session=[^;]*; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/);
      cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    }
    return { status: res.status, body: await res.json(), headers: res.headers };
  };
  return { call, get cookie() { return cookie; }, set cookie(c) { cookie = c; } };
}

const newEnv = () => ({ DB: d1(), ORIGIN, RP_ID });

async function register(b, device, name = 'Cosmin') {
  const o = await b.call('POST', '/api/register/options', { name });
  assert.equal(o.status, 200);
  return b.call('POST', '/api/register/verify', { flow: o.body.flow, response: await device.create(o.body.options) });
}
async function login(b, device, opts) {
  const o = await b.call('POST', '/api/login/options', {});
  return b.call('POST', '/api/login/verify', { flow: o.body.flow, response: await device.get(o.body.options, opts) });
}

test('create an account, sign out, sign back in with the passkey', async () => {
  const env = newEnv(), b = browser(env), phone = await makeDevice();
  assert.equal((await b.call('GET', '/api/me')).body.user, null);
  const r = await register(b, phone, '  Cosmin \u0007 ');
  assert.equal(r.status, 200);
  assert.equal(r.body.user.name, 'Cosmin');
  assert.equal(r.body.user.passkeys, 1);
  assert.match(r.body.recoveryCode, /^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
  assert.equal((await b.call('GET', '/api/me')).body.user.name, 'Cosmin');
  // Stored data: no recovery code or session token in the clear.
  const db = env.DB.raw;
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recovery WHERE secret_hash LIKE ?').get(`%${normalizeCode(r.body.recoveryCode)}%`).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?').get(b.cookie.split('=')[1]).n, 0);

  assert.equal((await b.call('POST', '/api/logout')).status, 200);
  assert.equal(b.cookie, '');
  assert.equal((await b.call('GET', '/api/me')).body.user, null);

  const l = await login(b, phone);
  assert.equal(l.status, 200);
  assert.equal(l.body.user.name, 'Cosmin');
  assert.equal(db.prepare('SELECT counter FROM passkeys').get().counter, 1);
});

test('forged, replayed and foreign sign-ins are refused', async () => {
  const env = newEnv(), b = browser(env), phone = await makeDevice();
  await register(b, phone);
  await b.call('POST', '/api/logout');
  // Bad signature
  assert.equal((await login(b, phone, { tamper: true })).status, 400);
  // Signed for another website
  assert.equal((await login(b, phone, { origin: 'https://evil.example' })).status, 400);
  // A passkey this server never saw
  assert.equal((await login(b, await makeDevice())).status, 404);
  // Replay: the same challenge twice
  const o = await b.call('POST', '/api/login/options', {});
  const resp = await phone.get(o.body.options);
  assert.equal((await b.call('POST', '/api/login/verify', { flow: o.body.flow, response: resp })).status, 200);
  await b.call('POST', '/api/logout');
  assert.equal((await b.call('POST', '/api/login/verify', { flow: o.body.flow, response: resp })).status, 400);
  // A challenge minted for registration can't be spent on login
  const reg = await b.call('POST', '/api/register/options', { name: 'X' });
  assert.equal((await b.call('POST', '/api/login/verify', { flow: reg.body.flow, response: await phone.get(reg.body.options) })).status, 400);
  // Registration without user verification (no Face ID / PIN) is refused
  const o2 = await b.call('POST', '/api/register/options', { name: 'NoUV' });
  assert.equal((await b.call('POST', '/api/register/verify', { flow: o2.body.flow, response: await (await makeDevice()).create(o2.body.options, { uv: false }) })).status, 400);
  // Expired challenge
  const o3 = await b.call('POST', '/api/login/options', {});
  env.DB.raw.prepare('UPDATE challenges SET expires = 0').run();
  assert.equal((await b.call('POST', '/api/login/verify', { flow: o3.body.flow, response: await phone.get(o3.body.options) })).status, 400);
});

test('requests from other sites, without JSON, or oversized are refused', async () => {
  const env = newEnv(), b = browser(env);
  assert.equal((await b.call('POST', '/api/register/options', { name: 'A' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await b.call('POST', '/api/register/options', { name: 'A' }, { origin: null })).status, 403);
  assert.equal((await b.call('POST', '/api/register/options', { name: 'A' }, { type: 'text/plain' })).status, 415);
  assert.equal((await b.call('POST', '/api/register/options', { name: 'x'.repeat(20000) })).status, 413);
  assert.equal((await b.call('POST', '/api/register/options', { name: ' ​ ' })).status, 400);
  assert.equal((await b.call('GET', '/api/nope')).status, 404);
  assert.equal((await b.call('POST', '/api/register/options', { name: { a: 1 } })).status, 400, 'a name must be text');
  assert.equal((await b.call('POST', '/api/recover', { code: ['x'] })).status, 400, 'a code must be text');
  const big = await handleApi(new Request(`${ORIGIN}/api/recover`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', 'content-length': '99999999' }, body: '{}' }), env);
  assert.equal(big.status, 413, 'refused from the declared size, before reading');
  assert.match((await b.call('GET', '/api/me')).headers.get('content-security-policy'), /frame-ancestors 'none'/);
  for (const p of ['/api/name', '/api/delete', '/api/recovery-code', '/api/passkeys/options']) assert.equal((await b.call('POST', p, { name: 'Z' })).status, 401, p);
  assert.equal((await b.call('GET', '/api/export')).status, 401);
  b.cookie = '__Host-cm_session=' + 'A'.repeat(43);
  assert.equal((await b.call('GET', '/api/me')).body.user, null);
});

test('a lost passkey: the recovery code gets you in once, then a new code and a new passkey', async () => {
  const env = newEnv(), b = browser(env), phone = await makeDevice();
  const { body } = await register(b, phone);
  const first = body.recoveryCode;
  const other = browser(env); // a new phone, signed out
  assert.equal((await other.call('POST', '/api/recover', { code: 'nope' })).status, 400);
  assert.equal((await other.call('POST', '/api/recover', { code: newRecoveryCode() })).status, 400);
  const r = await other.call('POST', '/api/recover', { code: first.toLowerCase().replace(/-/g, ' ') });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.name, 'Cosmin');
  assert.notEqual(r.body.recoveryCode, first);
  assert.equal((await browser(env).call('POST', '/api/recover', { code: first })).status, 400, 'a used code is burned');
  assert.equal((await b.call('GET', '/api/me')).body.user, null, 'the lost phone is signed out');
  // Add a passkey on the new phone
  const newPhone = await makeDevice();
  const o = await other.call('POST', '/api/passkeys/options', {});
  assert.equal(o.status, 200);
  assert.deepEqual(o.body.options.excludeCredentials.map((c) => c.id), [phone.credId]);
  const v = await other.call('POST', '/api/passkeys/verify', { flow: o.body.flow, response: await newPhone.create(o.body.options) });
  assert.equal(v.body.user.passkeys, 2);
  await other.call('POST', '/api/logout');
  assert.equal((await login(other, newPhone)).status, 200);
  // Someone else's "add passkey" challenge can't be used on your account
  const mallory = browser(env);
  await register(mallory, await makeDevice(), 'Mallory');
  const mo = await mallory.call('POST', '/api/passkeys/options', {});
  assert.equal((await other.call('POST', '/api/passkeys/verify', { flow: mo.body.flow, response: await (await makeDevice()).create(mo.body.options) })).status, 400);
  // A fresh code replaces the old one
  const fresh = (await other.call('POST', '/api/recovery-code', {})).body.recoveryCode;
  assert.equal((await browser(env).call('POST', '/api/recover', { code: r.body.recoveryCode })).status, 400);
  assert.equal((await browser(env).call('POST', '/api/recover', { code: fresh })).status, 200);
});

test('rename, export everything, delete everything', async () => {
  const env = newEnv(), b = browser(env), phone = await makeDevice();
  await register(b, phone);
  assert.equal((await b.call('POST', '/api/name', { name: '' })).status, 400);
  assert.equal((await b.call('POST', '/api/name', { name: 'Cosmin 🧩' })).body.user.name, 'Cosmin 🧩');
  const ex = await b.call('GET', '/api/export');
  assert.equal(ex.status, 200);
  assert.match(ex.headers.get('content-disposition'), /attachment/);
  assert.equal(ex.body.account.name, 'Cosmin 🧩');
  assert.equal(ex.body.passkeys.length, 1);
  assert.equal(ex.body.recovery[0].kind, 'code');
  assert.ok(!JSON.stringify(ex.body).includes('secret_hash') && !JSON.stringify(ex.body).includes('token_hash'));
  const other = browser(env);
  await register(other, await makeDevice(), 'Friend');
  assert.equal((await b.call('POST', '/api/delete', {})).status, 200);
  assert.equal(b.cookie, '');
  const db = env.DB.raw;
  for (const t of ['users', 'passkeys', 'recovery', 'sessions']) assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 1, `${t}: only Friend's row is left`);
  assert.equal((await login(b, phone)).status, 404);
});

test('nightly cleanup removes expired sessions and accounts unused for 2 years', async () => {
  const env = newEnv(), b = browser(env), phone = await makeDevice();
  await register(b, phone);
  const db = env.DB.raw;
  await cleanup(env, Date.now() + 61 * 864e5);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1);
  await cleanup(env, Date.now() + 731 * 864e5);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM passkeys').get().n, 0);
});

test('an old device signs in with a one-time code from a signed-in one', async () => {
  const env = newEnv(), phone = browser(env);
  const { body } = await register(phone, await makeDevice());
  const old = browser(env);
  assert.equal((await old.call('POST', '/api/link/new', {})).status, 401, 'only a signed-in device can make a code');
  const { code, expires } = (await phone.call('POST', '/api/link/new', {})).body;
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.ok(expires > Date.now() && expires <= Date.now() + 5 * 60e3);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM challenges WHERE challenge LIKE ?').get(`%${normalizeCode(code)}%`).n, 0, 'stored hashed');
  assert.equal((await old.call('POST', '/api/link/use', { code: 'ABCD' })).status, 400);
  assert.equal((await old.call('POST', '/api/link/use', { code: 'ABCD-EFGH' })).status, 400);
  const r = await old.call('POST', '/api/link/use', { code: code.toLowerCase() });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.name, 'Cosmin');
  assert.equal((await old.call('GET', '/api/me')).body.user.name, 'Cosmin');
  assert.equal((await phone.call('GET', '/api/me')).body.user.name, 'Cosmin', 'the phone stays signed in');
  assert.equal((await browser(env).call('POST', '/api/link/use', { code })).status, 400, 'works once');
  assert.equal((await browser(env).call('POST', '/api/recover', { code: body.recoveryCode })).status, 200, 'the recovery code is untouched');
  // A new code replaces the old one; an expired code fails.
  const phone2 = browser(env);
  await register(phone2, await makeDevice(), 'Two');
  const c1 = (await phone2.call('POST', '/api/link/new', {})).body.code;
  const c2 = (await phone2.call('POST', '/api/link/new', {})).body.code;
  assert.equal((await browser(env).call('POST', '/api/link/use', { code: c1 })).status, 400);
  env.DB.raw.prepare("UPDATE challenges SET expires = 0 WHERE kind = 'link'").run();
  assert.equal((await browser(env).call('POST', '/api/link/use', { code: c2 })).status, 400);
});

test('sign-ups need a passed human check when Turnstile is on, and stop at the daily cap', async (t) => {
  const env = { ...newEnv(), TURNSTILE_SITEKEY: 'site', TURNSTILE_SECRET: 'secret', NEW_ACCOUNTS_PER_DAY: '2' };
  const seen = [];
  const verdicts = { good: { success: true, action: 'register', hostname: RP_ID }, bad: { success: false }, elsewhere: { success: true, action: 'register', hostname: 'evil.example' }, wrongAction: { success: true, action: 'login', hostname: RP_ID }, badSecret: { success: false, 'error-codes': ['invalid-input-secret'] } };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(init.body.get('secret'), 'secret');
    seen.push(init.body.get('response'));
    return new Response(JSON.stringify(verdicts[init.body.get('response')] ?? { success: false }));
  });
  const b = browser(env);
  assert.equal((await b.call('GET', '/api/me')).body.turnstile, 'site', 'the page learns the public site key');
  const start = (turnstile) => b.call('POST', '/api/register/options', { name: 'A', turnstile });
  assert.equal((await start(undefined)).status, 400);
  assert.equal((await start('bad')).status, 403);
  assert.equal((await start('elsewhere')).status, 403, 'a token solved on another site');
  assert.equal((await start('wrongAction')).status, 403);
  assert.equal((await start('badSecret')).status, 503, 'a misconfigured secret pauses sign-ups');
  assert.equal((await start('good')).status, 200);
  assert.deepEqual(seen, ['bad', 'elsewhere', 'wrongAction', 'badSecret', 'good']);
  // Without the secret, sign-ups pause rather than skip the check.
  assert.equal((await browser({ ...env, TURNSTILE_SECRET: '' }).call('POST', '/api/register/options', { name: 'A', turnstile: 'good' })).status, 503);
  // Daily cap: 2 accounts, then sign-ups pause.
  for (const name of ['One', 'Two']) {
    const o = await browser(env).call('POST', '/api/register/options', { name, turnstile: 'good' });
    const x = browser(env);
    assert.equal((await x.call('POST', '/api/register/verify', { flow: o.body.flow, response: await (await makeDevice()).create(o.body.options) })).status, 200);
  }
  assert.equal((await start('good')).status, 503);
  env.DB.raw.prepare('UPDATE users SET created = created - 2 * 864e5').run();
  assert.equal((await start('good')).status, 200, 'the cap counts only the last 24 hours');
});
