// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// Shared by the API tests: a real SQLite database standing in for D1, a browser with a cookie jar, and sign-up/sign-in.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleApi } from '../../worker/index.js';
import { makeDevice } from './passkey.mjs';

export const ORIGIN = 'https://crossmin.app';
export const RP_ID = 'crossmin.app';
export { makeDevice };
// ---- D1 stand-in ----
export function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of fs.readdirSync(new URL('../../migrations/', import.meta.url)).sort()) db.exec(fs.readFileSync(new URL(`../../migrations/${f}`, import.meta.url), 'utf8'));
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
export function browser(env) {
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

export const newEnv = () => ({ DB: d1(), ORIGIN, RP_ID });

export async function register(b, device, name = 'Cosmin') {
  const o = await b.call('POST', '/api/register/options', { name });
  assert.equal(o.status, 200);
  return b.call('POST', '/api/register/verify', { flow: o.body.flow, response: await device.create(o.body.options) });
}
export async function login(b, device, opts) {
  const o = await b.call('POST', '/api/login/options', {});
  return b.call('POST', '/api/login/verify', { flow: o.body.flow, response: await device.get(o.body.options, opts) });
}

