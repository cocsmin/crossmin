// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The server half of crossmin.app. Everything that isn't /api/* is a static file served by Cloudflare
// before this code runs. Accounts are optional: a display name, passkeys, and a recovery code.
//
// Security model, in short:
// - Sign-in is a passkey (WebAuthn, user verification required) or a one-time recovery code.
// - The session is a random 256-bit token in a __Host- cookie: HttpOnly, Secure, SameSite=Strict.
//   The database keeps only its SHA-256, so a database leak can't be replayed as a login.
// - Every POST must come from our own origin with a JSON body (on top of SameSite=Strict) against CSRF.
// - Recovery codes have 100 random bits and are stored as SHA-256; using one burns it and issues a new one.
// - No IP addresses, emails or passwords are stored. Rate limits use the IP in memory only.
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

const DAY = 864e5;
const SESSION_DAYS = 60;
const INACTIVE_DAYS = 730; // accounts unused for 2 years are deleted (the privacy page promises this)
const CHALLENGE_MS = 5 * 60e3;
const MAX_PASSKEYS = 10;
const MAX_BODY = 16_000;
const COOKIE = '__Host-cm_session';
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const enc = new TextEncoder();
const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const randomId = (n = 16) => isoBase64URL.fromBuffer(randomBytes(n));
const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Same rule as the app's cleanName: no control characters, at most 24 characters counted whole.
export const cleanName = (s) => Array.from((typeof s === 'string' ? s : '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()).slice(0, 24).join('').trim();

// Random Crockford base32 (5 bits a character), grouped for reading aloud.
const crockford = (n, group) => [...randomBytes(n)].map((b) => CROCKFORD[b & 31]).join('').match(new RegExp(`.{${group}}`, 'g')).join('-');
// Recovery code: 20 characters = 100 random bits, XXXXX-XXXXX-XXXXX-XXXXX.
export const newRecoveryCode = () => crockford(20, 5);
// Device code: 8 characters = 40 bits, XXXX-XXXX. Enough because it lives 5 minutes, works once, and guesses are rate limited.
const newLinkCode = () => crockford(8, 4);
const LINK_MS = 5 * 60e3;

// ---- spam defence for sign-ups ----
// 1. Cloudflare Turnstile proves a person is there (on when TURNSTILE_SITEKEY is set; then the secret is required).
// 2. A cap on new accounts per day keeps a flood from eating the database's free daily writes.
async function checkHuman(env, token) {
  if (!env.TURNSTILE_SITEKEY) return; // not configured: local dev and tests
  if (!env.TURNSTILE_SECRET) throw new HttpError(503, 'New accounts are paused for a moment. Try again later.');
  if (typeof token !== 'string' || !token || token.length > 2048) throw new HttpError(400, 'Finish the “are you human” check first.');
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', token);
  let r;
  try {
    r = await (await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body })).json();
  } catch {
    throw new HttpError(503, 'Couldn’t run the human check. Try again in a moment.');
  }
  // A wrong or missing secret is our setup problem, not the visitor's: say sign-ups are paused.
  if ((r?.['error-codes'] ?? []).some((c) => String(c).includes('secret'))) throw new HttpError(503, 'New accounts are paused for a moment. Try again later.');
  if (!r?.success || r.action !== 'register' || r.hostname !== env.RP_ID) throw new HttpError(403, 'The human check didn’t pass. Try again.');
}

async function checkDailyCap(env) {
  const cap = Number(env.NEW_ACCOUNTS_PER_DAY) || 500;
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE created > ?').bind(Date.now() - DAY).first();
  if (n >= cap) throw new HttpError(503, 'Lots of people joined today, so new accounts are paused until tomorrow. Everything else works as usual.');
}
// Forgiving input: any case, spaces or dashes, and the letters people confuse with digits.
export const normalizeCode = (s) => (typeof s === 'string' ? s : '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer', ...headers,
  },
});

const cookieHeader = (token, maxAgeSecs) => `${COOKIE}=${token}; Path=/; Max-Age=${maxAgeSecs}; HttpOnly; Secure; SameSite=Strict`;
const readCookie = (req) => (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? null;

async function readJson(req) {
  if (!(req.headers.get('content-type') ?? '').startsWith('application/json')) throw new HttpError(415, 'Expected JSON.');
  if (Number(req.headers.get('content-length')) > MAX_BODY) throw new HttpError(413, 'Too big.'); // refuse before reading it
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'Too big.');
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw 0;
    return body;
  } catch {
    throw new HttpError(400, 'Bad request.');
  }
}

async function limit(env, binding, req, path) {
  const limiter = env[binding];
  if (!limiter) return; // not bound (tests, local dev)
  const { success } = await limiter.limit({ key: `${req.headers.get('cf-connecting-ip') ?? 'unknown'}:${path}` });
  if (!success) throw new HttpError(429, 'Too many tries. Wait a minute and try again.');
}

// ---- sessions ----

async function startSession(env, userId) {
  const token = randomId(32);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), userId, now, now + SESSION_DAYS * DAY).run();
  return cookieHeader(token, SESSION_DAYS * 86400);
}

// The signed-in user, or null. Slides the session forward (at most once a day) while it's in use.
async function currentUser(env, req) {
  const token = readCookie(req);
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const hash = await sha256(token);
  const now = Date.now();
  const row = await env.DB.prepare('SELECT s.user_id, s.expires, u.name, u.created, u.last_seen FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').bind(hash).first();
  if (!row) return null;
  if (row.expires < now) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    return null;
  }
  const user = { id: row.user_id, name: row.name, created: row.created, hash, token };
  if (row.expires - now < (SESSION_DAYS - 1) * DAY) {
    await env.DB.batch([
      env.DB.prepare('UPDATE sessions SET expires = ? WHERE token_hash = ?').bind(now + SESSION_DAYS * DAY, hash),
      env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(now, row.user_id),
    ]);
    user.refresh = cookieHeader(token, SESSION_DAYS * 86400);
  }
  return user;
}

async function requireUser(env, req) {
  const user = await currentUser(env, req);
  if (!user) throw new HttpError(401, 'You’re signed out.');
  // Signed-in writes are limited too, so a script with a session can't flood the database.
  if (req.method !== 'GET') await limit(env, 'AUTH_LIMIT', req, `user:${new URL(req.url).pathname}`);
  return user;
}

async function publicUser(env, userId) {
  const u = await env.DB.prepare('SELECT id, name, created FROM users WHERE id = ?').bind(userId).first();
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?').bind(userId).first();
  return { id: u.id, name: u.name, created: u.created, passkeys: n };
}

// ---- challenges (one use, five minutes) ----

async function saveChallenge(env, kind, challenge, userId = null, name = null) {
  const id = randomId();
  await env.DB.prepare('INSERT INTO challenges (id, challenge, kind, user_id, name, expires) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, challenge, kind, userId, name, Date.now() + CHALLENGE_MS).run();
  return id;
}

async function takeChallenge(env, kind, id) {
  if (typeof id !== 'string' || !/^[\w-]{22}$/.test(id)) throw new HttpError(400, 'That took too long. Try again.');
  const row = await env.DB.prepare('DELETE FROM challenges WHERE id = ? AND kind = ? RETURNING challenge, user_id, name, expires').bind(id, kind).first();
  if (!row || row.expires < Date.now()) throw new HttpError(400, 'That took too long. Try again.');
  return row;
}

const rp = (env) => ({ rpID: env.RP_ID, origin: env.ORIGIN });

// ---- recovery codes ----

async function issueRecoveryCode(env, userId) {
  const code = newRecoveryCode();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM recovery WHERE user_id = ? AND kind = 'code'").bind(userId),
    env.DB.prepare("INSERT INTO recovery (user_id, kind, secret_hash, created) VALUES (?, 'code', ?, ?)").bind(userId, await sha256(normalizeCode(code)), Date.now()),
  ]);
  return code;
}

// ---- passkeys ----

async function registrationOptions(env, { userId, name, exclude = [] }) {
  return generateRegistrationOptions({
    rpName: 'Crossmin',
    rpID: env.RP_ID,
    userID: isoBase64URL.toBuffer(userId),
    userName: name,
    userDisplayName: name,
    attestationType: 'none',
    excludeCredentials: exclude.map((p) => ({ id: p.id, transports: p.transports ? JSON.parse(p.transports) : undefined })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
}

async function verifyNewPasskey(env, response, expectedChallenge) {
  let result;
  try {
    result = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: env.ORIGIN, expectedRPID: env.RP_ID, requireUserVerification: true });
  } catch {
    throw new HttpError(400, 'That passkey didn’t check out. Try again.');
  }
  if (!result.verified) throw new HttpError(400, 'That passkey didn’t check out. Try again.');
  const { credential } = result.registrationInfo;
  return { id: credential.id, publicKey: isoBase64URL.fromBuffer(credential.publicKey), counter: credential.counter, transports: JSON.stringify(credential.transports ?? []) };
}

const insertPasskey = (env, userId, pk) => env.DB.prepare('INSERT INTO passkeys (id, user_id, public_key, counter, transports, created) VALUES (?, ?, ?, ?, ?, ?)')
  .bind(pk.id, userId, pk.publicKey, pk.counter, pk.transports, Date.now());

// ---- routes ----

const routes = {
  'GET /api/me': async (env, req) => {
    const user = await currentUser(env, req);
    if (!user) return json({ user: null, turnstile: env.TURNSTILE_SITEKEY || null });
    return json({ user: await publicUser(env, user.id), turnstile: env.TURNSTILE_SITEKEY || null }, 200, user.refresh ? { 'set-cookie': user.refresh } : {});
  },

  'POST /api/register/options': async (env, req) => {
    await limit(env, 'AUTH_LIMIT', req, 'register');
    const { name, turnstile } = await readJson(req);
    const clean = cleanName(name);
    if (!clean) throw new HttpError(400, 'Pick a name first.');
    await checkDailyCap(env);
    await checkHuman(env, turnstile);
    const userId = randomId();
    const options = await registrationOptions(env, { userId, name: clean });
    return json({ flow: await saveChallenge(env, 'register', options.challenge, userId, clean), options });
  },

  'POST /api/register/verify': async (env, req) => {
    await limit(env, 'AUTH_LIMIT', req, 'register');
    const { flow, response } = await readJson(req);
    const ch = await takeChallenge(env, 'register', flow);
    const pk = await verifyNewPasskey(env, response, ch.challenge);
    await checkDailyCap(env);
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, name, created, last_seen) VALUES (?, ?, ?, ?)').bind(ch.user_id, ch.name, now, now),
      insertPasskey(env, ch.user_id, pk),
    ]);
    const recoveryCode = await issueRecoveryCode(env, ch.user_id);
    return json({ user: await publicUser(env, ch.user_id), recoveryCode }, 200, { 'set-cookie': await startSession(env, ch.user_id) });
  },

  'POST /api/login/options': async (env, req) => {
    await limit(env, 'AUTH_LIMIT', req, 'login');
    await readJson(req);
    const options = await generateAuthenticationOptions({ rpID: env.RP_ID, userVerification: 'required' });
    return json({ flow: await saveChallenge(env, 'login', options.challenge), options });
  },

  'POST /api/login/verify': async (env, req) => {
    await limit(env, 'AUTH_LIMIT', req, 'login');
    const { flow, response } = await readJson(req);
    const ch = await takeChallenge(env, 'login', flow);
    const id = typeof response?.id === 'string' ? response.id : '';
    const pk = await env.DB.prepare('SELECT id, user_id, public_key, counter, transports FROM passkeys WHERE id = ?').bind(id).first();
    if (!pk) throw new HttpError(404, 'That passkey isn’t on any Crossmin account. Its account may have been deleted.');
    let result;
    try {
      result = await verifyAuthenticationResponse({
        response, expectedChallenge: ch.challenge, expectedOrigin: env.ORIGIN, expectedRPID: env.RP_ID, requireUserVerification: true,
        credential: { id: pk.id, publicKey: isoBase64URL.toBuffer(pk.public_key), counter: pk.counter, transports: pk.transports ? JSON.parse(pk.transports) : undefined },
      });
    } catch {
      throw new HttpError(400, 'That passkey didn’t check out. Try again.');
    }
    if (!result.verified) throw new HttpError(400, 'That passkey didn’t check out. Try again.');
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('UPDATE passkeys SET counter = ?, last_used = ? WHERE id = ?').bind(result.authenticationInfo.newCounter, now, pk.id),
      env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(now, pk.user_id),
    ]);
    return json({ user: await publicUser(env, pk.user_id) }, 200, { 'set-cookie': await startSession(env, pk.user_id) });
  },

  // Lost your passkey: the recovery code signs you in once, then it's replaced by a new one.
  'POST /api/recover': async (env, req) => {
    await limit(env, 'RECOVER_LIMIT', req, 'recover');
    const { code } = await readJson(req);
    const norm = normalizeCode(code);
    if (!/^[0-9A-HJKMNP-TV-Z]{20}$/.test(norm)) throw new HttpError(400, 'That doesn’t look like a recovery code. It has 20 letters and digits.');
    const row = await env.DB.prepare("DELETE FROM recovery WHERE kind = 'code' AND secret_hash = ? RETURNING user_id").bind(await sha256(norm)).first();
    if (!row) throw new HttpError(400, 'That recovery code doesn’t match any account. Check it and try again.');
    // A lost device may still be signed in: recovering signs out everywhere else.
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(Date.now(), row.user_id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.user_id),
    ]);
    const recoveryCode = await issueRecoveryCode(env, row.user_id);
    return json({ user: await publicUser(env, row.user_id), recoveryCode }, 200, { 'set-cookie': await startSession(env, row.user_id) });
  },

  // Old phones and computers without passkeys: a signed-in device shows a short code, the other device types it.
  'POST /api/link/new': async (env, req) => {
    const user = await requireUser(env, req);
    await readJson(req);
    const code = newLinkCode();
    const expires = Date.now() + LINK_MS;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM challenges WHERE kind = 'link' AND user_id = ?").bind(user.id),
      env.DB.prepare("INSERT INTO challenges (id, challenge, kind, user_id, expires) VALUES (?, ?, 'link', ?, ?)").bind(randomId(), await sha256(normalizeCode(code)), user.id, expires),
    ]);
    return json({ code, expires });
  },

  'POST /api/link/use': async (env, req) => {
    await limit(env, 'RECOVER_LIMIT', req, 'link');
    const norm = normalizeCode((await readJson(req)).code);
    if (!/^[0-9A-HJKMNP-TV-Z]{8}$/.test(norm)) throw new HttpError(400, 'That doesn’t look like a device code. It has 8 letters and digits.');
    const row = await env.DB.prepare("DELETE FROM challenges WHERE kind = 'link' AND challenge = ? RETURNING user_id, expires").bind(await sha256(norm)).first();
    if (!row || row.expires < Date.now()) throw new HttpError(400, 'That code didn’t work. Codes last 5 minutes and work once: make a new one.');
    await env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(Date.now(), row.user_id).run();
    return json({ user: await publicUser(env, row.user_id) }, 200, { 'set-cookie': await startSession(env, row.user_id) });
  },

  'POST /api/passkeys/options': async (env, req) => {
    const user = await requireUser(env, req);
    await readJson(req);
    const existing = (await env.DB.prepare('SELECT id, transports FROM passkeys WHERE user_id = ?').bind(user.id).all()).results;
    if (existing.length >= MAX_PASSKEYS) throw new HttpError(400, `You already have ${MAX_PASSKEYS} passkeys.`);
    const options = await registrationOptions(env, { userId: user.id, name: user.name, exclude: existing });
    return json({ flow: await saveChallenge(env, 'add', options.challenge, user.id), options });
  },

  'POST /api/passkeys/verify': async (env, req) => {
    const user = await requireUser(env, req);
    const { flow, response } = await readJson(req);
    const ch = await takeChallenge(env, 'add', flow);
    if (ch.user_id !== user.id) throw new HttpError(400, 'That took too long. Try again.');
    const pk = await verifyNewPasskey(env, response, ch.challenge);
    await insertPasskey(env, user.id, pk).run();
    return json({ user: await publicUser(env, user.id) });
  },

  'POST /api/recovery-code': async (env, req) => {
    const user = await requireUser(env, req);
    await readJson(req);
    return json({ recoveryCode: await issueRecoveryCode(env, user.id) });
  },

  'POST /api/name': async (env, req) => {
    const user = await requireUser(env, req);
    const clean = cleanName((await readJson(req)).name);
    if (!clean) throw new HttpError(400, 'Your name can’t be empty.');
    await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(clean, user.id).run();
    return json({ user: await publicUser(env, user.id) });
  },

  'POST /api/logout': async (env, req) => {
    const token = readCookie(req);
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'set-cookie': cookieHeader('', 0) });
  },

  // GDPR access and portability: everything stored about you, as JSON.
  'GET /api/export': async (env, req) => {
    const user = await requireUser(env, req);
    const q = (sql) => env.DB.prepare(sql).bind(user.id);
    const [account, passkeys, recovery, sessions] = await env.DB.batch([
      q('SELECT id, name, created, last_seen FROM users WHERE id = ?'),
      q('SELECT id, transports, created, last_used FROM passkeys WHERE user_id = ?'),
      q('SELECT kind, created FROM recovery WHERE user_id = ?'),
      q('SELECT created, expires FROM sessions WHERE user_id = ?'),
    ]);
    const iso = (t) => (t ? new Date(t).toISOString() : null);
    return json({
      about: 'Everything crossmin.app stores about your account. Puzzle progress stays in your browser and is not included. Each passkey’s public key and the scrambled (SHA-256) recovery code are stored too; they can’t be turned back into anything usable, so they’re left out.',
      exported: new Date().toISOString(),
      account: account.results.map((a) => ({ id: a.id, name: a.name, created: iso(a.created), lastSeen: iso(a.last_seen) }))[0],
      passkeys: passkeys.results.map((p) => ({ id: p.id, transports: p.transports ? JSON.parse(p.transports) : [], created: iso(p.created), lastUsed: iso(p.last_used) })),
      recovery: recovery.results.map((r) => ({ kind: r.kind, created: iso(r.created) })),
      sessions: sessions.results.map((s) => ({ created: iso(s.created), expires: iso(s.expires) })),
    }, 200, { 'content-disposition': 'attachment; filename="crossmin-account.json"' });
  },

  // GDPR erasure: gone at once, no grace period, no backup kept by us.
  'POST /api/delete': async (env, req) => {
    const user = await requireUser(env, req);
    await readJson(req);
    await deleteUser(env, user.id);
    return json({ ok: true }, 200, { 'set-cookie': cookieHeader('', 0) });
  },
};

const deleteUser = (env, id) => env.DB.batch(['sessions', 'passkeys', 'recovery', 'challenges'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(id))
  .concat(env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id)));

export async function handleApi(req, env) {
  const url = new URL(req.url);
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) return json({ error: 'Not found.' }, 404);
  // Writes must come from our own pages (SameSite=Strict already blocks other sites' cookies; this is the belt to its braces).
  if (req.method !== 'GET' && req.headers.get('origin') !== env.ORIGIN) return json({ error: 'Forbidden.' }, 403);
  try {
    return await handler(env, req);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e?.message); // no request data: keeps names and tokens out of logs
    return json({ error: 'Something went wrong on our side. Try again in a moment.' }, 500);
  }
}

// Nightly cleanup: expired sessions and challenges, and accounts nobody has used for 2 years.
export async function cleanup(env, now = Date.now()) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare('DELETE FROM challenges WHERE expires < ?').bind(now),
  ]);
  const stale = (await env.DB.prepare('SELECT id FROM users WHERE last_seen < ?').bind(now - INACTIVE_DAYS * DAY).all()).results;
  for (const { id } of stale) await deleteUser(env, id);
}

export default {
  fetch: (req, env) => (new URL(req.url).pathname.startsWith('/api/') ? handleApi(req, env) : env.ASSETS.fetch(req)),
  scheduled: (_event, env, ctx) => ctx.waitUntil(cleanup(env)),
};
