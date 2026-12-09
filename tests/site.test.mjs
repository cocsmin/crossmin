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
