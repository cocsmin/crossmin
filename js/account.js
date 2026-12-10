// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The account page (#/account). Optional: progress and streaks stay on this device with or without it.
// Sign-in is a passkey (Face ID, fingerprint or the device PIN); a one-time recovery code is the way back in.
import { esc, toast } from './ui.js';
import { settings, saveSettings, fmtTime } from './store.js';
import { setSignedIn, syncNow } from './sync.js';
import { cleanName } from './challenge.js';

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const canPasskey = () => !!window.PublicKeyCredential && !!navigator.credentials?.create;

async function api(path, body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, body === undefined
      ? { credentials: 'same-origin' }
      : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error(navigator.onLine ? 'Couldn’t reach Crossmin. Try again in a moment.' : 'You’re offline. Accounts need a connection.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { status: res.status });
  return data;
}

// The browser's passkey dialogs speak ArrayBuffers; the server speaks base64url JSON.
async function createPasskey(o) {
  const cred = await navigator.credentials.create({ publicKey: {
    ...o, challenge: unb64(o.challenge), user: { ...o.user, id: unb64(o.user.id) },
    excludeCredentials: (o.excludeCredentials ?? []).map((c) => ({ ...c, id: unb64(c.id) })),
  } });
  return {
    id: cred.id, rawId: b64(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment ?? undefined,
    clientExtensionResults: cred.getClientExtensionResults(),
    response: { clientDataJSON: b64(cred.response.clientDataJSON), attestationObject: b64(cred.response.attestationObject), transports: cred.response.getTransports?.() ?? [] },
  };
}
async function usePasskey(o) {
  const cred = await navigator.credentials.get({ publicKey: {
    ...o, challenge: unb64(o.challenge), allowCredentials: (o.allowCredentials ?? []).map((c) => ({ ...c, id: unb64(c.id) })),
  } });
  return {
    id: cred.id, rawId: b64(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment ?? undefined,
    clientExtensionResults: cred.getClientExtensionResults(),
    response: {
      clientDataJSON: b64(cred.response.clientDataJSON), authenticatorData: b64(cred.response.authenticatorData),
      signature: b64(cred.response.signature), userHandle: cred.response.userHandle ? b64(cred.response.userHandle) : undefined,
    },
  };
}
// Turns the browser's passkey errors into words.
const passkeyError = (e) => e?.name === 'NotAllowedError' ? 'Cancelled, or the passkey prompt timed out.'
  : e?.name === 'InvalidStateError' ? 'This device already has a passkey for your account.'
  : e?.message || 'That didn’t work. Try again.';

// Cloudflare Turnstile, the "are you human" check on sign-up. Loaded only when the create form is on screen.
let turnstileApi = null, turnstileToken = null, turnstileWidget = null;
const loadTurnstile = () => turnstileApi ??= new Promise((resolve, reject) => {
  const s = Object.assign(document.createElement('script'), { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true });
  s.onload = () => resolve(window.turnstile);
  s.onerror = () => { turnstileApi = null; reject(new Error('Couldn’t load the human check. Check your connection and try again.')); };
  document.head.append(s);
});
async function mountHumanCheck(el) {
  const box = el.querySelector('[data-human]');
  if (!box || !state.turnstile) return;
  turnstileToken = null;
  try {
    const ts = await loadTurnstile();
    if (!box.isConnected) return;
    turnstileWidget = ts.render(box, {
      sitekey: state.turnstile, action: 'register', size: 'flexible',
      theme: document.documentElement.dataset.theme === 'night' ? 'dark' : 'light',
      callback: (tok) => { turnstileToken = tok; },
      'expired-callback': () => { turnstileToken = null; },
      'error-callback': () => { turnstileToken = null; },
    });
  } catch (e) { box.textContent = e.message; }
}
// A token works once: after any sign-up attempt, get a fresh one.
const resetHumanCheck = () => { turnstileToken = null; if (turnstileWidget != null) window.turnstile?.reset(turnstileWidget); };

// With lots of friends, lists stay short: the top 5 on the board (plus you, wherever you are) and 8 names in the list.
const BOARD_TOP = 5, FRIENDS_TOP = 8, GAP = {};
function shortBoard(board, all) {
  const ranked = board.map((r, i) => ({ ...r, rank: i + 1 }));
  if (all || ranked.length <= BOARD_TOP + 1) return ranked;
  const me = ranked.find((r) => r.me);
  const top = ranked.slice(0, BOARD_TOP);
  return me && me.rank > BOARD_TOP ? [...top, GAP, me] : top;
}

// The account name also signs your challenge links.
const syncName = (user) => { if (user && settings.name !== user.name) { settings.name = user.name; saveSettings(); } };

// What the page shows: 'loading' | 'error' | 'out' | 'in', plus a fresh recovery code to show once.
let state = { view: 'loading' };

const codeBox = (code, afterRecovery) => `
  <section class="acct-card acct-code" aria-labelledby="code-h">
    <h2 id="code-h">${afterRecovery ? 'You’re back in. Here’s your new recovery code' : 'Save your recovery code'}</h2>
    <p>If you ever lose your passkey, this code gets you back in${afterRecovery ? '. Your old code no longer works, and every other device was signed out' : ''}. It’s shown only this once, and Crossmin can’t show it again.</p>
    <p class="code" data-code>${esc(code)}</p>
    <div class="acct-row"><button class="btn" data-a="copy">Copy code</button><button class="btn ghost" data-a="saved">I’ve saved it</button></div>
    ${afterRecovery && canPasskey() ? '<p>Next, add a passkey on this device so you won’t need the code to sign in here.</p><button class="btn ghost" data-a="add">Add a passkey here</button>' : ''}
  </section>`;

function pageHtml() {
  const s = state;
  const head = `<header class="col-head help-head">
      <span class="label">${s.view === 'in' ? 'Account' : 'Optional'}</span>
      <h1>Your account</h1>
      <p>${s.view === 'in' ? `Signed in as <b>${esc(s.user.name)}</b>.` : 'Crossmin works without one: your progress and streak stay on this device. With an account they follow you to all your devices, and you can add friends.'}</p>
    </header>`;
  if (s.view === 'loading') return `${head}<p class="acct-note" role="status">Checking…</p>`;
  if (s.view === 'error') return `${head}<p class="acct-note" role="alert">${esc(s.error)}</p><button class="btn ghost" data-a="retry">Try again</button>`;
  // Someone's invite link brought you here.
  const invite = s.invite ? `<section class="acct-card acct-code" aria-labelledby="inv-h">
      <h2 id="inv-h">${esc(s.invite.name)} invited you</h2>
      ${s.view === 'in' ? `<p>Become friends to see each other’s times on the puzzles you both play.</p>
      <div class="acct-row"><button class="btn" data-a="invite-accept">Add ${esc(s.invite.name)}</button><button class="btn ghost" data-a="invite-dismiss">Not now</button></div>`
      : `<p>Create an account or sign in below, then you can add ${esc(s.invite.name)} as a friend.</p>`}
    </section>` : '';
  if (s.view === 'out') return `${head}${invite}
    <section class="acct-card" aria-labelledby="new-h">
      <h2 id="new-h">Create an account</h2>
      ${canPasskey() ? `
      <label class="acct-label" for="acct-name">Your name<small>What friends will see. You can change it later.</small></label>
      <input id="acct-name" class="name-input acct-input" maxlength="24" autocomplete="nickname" value="${esc(settings.name)}" placeholder="A name friends know">
      ${s.turnstile ? '<div class="acct-human" data-human></div>' : ''}
      <button class="btn" data-a="create">Create with a passkey</button>
      <p class="acct-small">A passkey uses your phone’s Face ID, fingerprint or PIN. No email, no password. You’ll also get a recovery code. By creating an account you agree to the <a href="#/privacy">privacy page</a>. Accounts are for ages 13 and up.</p>`
      : '<p>This browser can’t make passkeys, so create your account on your phone or another computer. Then sign in here with a code from it, below.</p>'}
    </section>
    <section class="acct-card" aria-labelledby="in-h">
      <h2 id="in-h">Already have one?</h2>
      ${canPasskey() ? '<button class="btn ghost" data-a="login">Sign in with a passkey</button><p class="acct-small">No passkey on this computer? The passkey window can show a QR code to scan with your phone.</p>' : ''}
      <details class="acct-recover"${canPasskey() ? '' : ' open'}>
        <summary>Old phone or computer? Use a code from another device</summary>
        <p class="acct-small">On a device where you’re signed in, open Account and tap “Sign in on another device”. Type the code it shows here.</p>
        <label class="acct-label" for="acct-link">Device code</label>
        <input id="acct-link" class="name-input acct-input" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX">
        <button class="btn ghost" data-a="link">Sign in</button>
      </details>
      <details class="acct-recover">
        <summary>Lost your passkey? Use your recovery code</summary>
        <label class="acct-label" for="acct-code">Recovery code</label>
        <input id="acct-code" class="name-input acct-input" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-XXXXX">
        <button class="btn ghost" data-a="recover">Sign in with the code</button>
      </details>
    </section>`;
  // Signed in
  const hints = (n) => (n ? ` · ${n} hint${n > 1 ? 's' : ''}` : ' · no hints');
  const board = s.board ?? [];
  const waiting = s.friends ? s.friends.length - board.filter((r) => !r.me).length : 0;
  const friends = !s.friends ? '<p class="acct-note" role="status">Loading friends…</p>' : `
      ${s.daily ? `<h3 class="acct-sub">Today’s daily</h3>
      ${board.length ? `<ol class="acct-board">${shortBoard(board, s.showAll).map((r) => r === GAP ? '<li class="gap" aria-hidden="true">…</li>'
        : `<li${r.me ? ' class="me"' : ''}><b><span class="rank">${r.rank}</span>${r.me ? 'You' : esc(r.name)}</b><span>${fmtTime(r.secs * 1000)}${hints(r.hints)}</span></li>`).join('')}</ol>
      ${board.length > BOARD_TOP + 1 ? `<button class="link" data-a="board-all">${s.showAll ? 'Show fewer' : `Show all ${board.length}`}</button>` : ''}` : '<p class="acct-small">Nobody has solved it yet.</p>'}
      ${waiting > 0 ? `<p class="acct-small">${waiting === 1 ? '1 friend hasn’t' : `${waiting} friends haven’t`} solved it yet.</p>` : ''}` : ''}
      <h3 class="acct-sub">Your friends</h3>
      ${s.friends.length ? `<ul class="acct-friends">${(s.showFriends ? s.friends : s.friends.slice(0, FRIENDS_TOP)).map((f) => `<li><span>${esc(f.name)}</span><button class="btn ghost danger" data-a="unfriend" data-id="${esc(f.id)}">Remove</button></li>`).join('')}</ul>`
        : '<p class="acct-small">No friends yet. Send someone your invite link.</p>'}
      ${s.friends.length > FRIENDS_TOP ? `<button class="link" data-a="friends-all">${s.showFriends ? 'Show fewer' : `Show all ${s.friends.length} friends`}</button>` : ''}
      <h3 class="acct-sub">Your invite link</h3>
      <p class="acct-link-url">${esc(`${location.origin}/#/friend/${s.friendCode}`)}</p>
      <div class="acct-row"><button class="btn" data-a="invite-share">Send invite link</button><button class="btn ghost" data-a="invite-new">New link</button></div>
      <p class="acct-small">Anyone with the link can ask to be your friend; a new link stops the old one. Friends see your name and your times and hints on puzzles, never your letters.</p>`;
  return `${head}${invite}
    ${s.code ? codeBox(s.code, s.recovered) : ''}
    <section class="acct-card" aria-labelledby="name-h">
      <h2 id="name-h">Name</h2>
      <label class="acct-label" for="acct-name">Shown to friends<small>Up to 24 characters</small></label>
      <input id="acct-name" class="name-input acct-input" maxlength="24" autocomplete="nickname" value="${esc(s.user.name)}">
      <button class="btn ghost" data-a="rename">Save name</button>
    </section>
    <section class="acct-card" aria-labelledby="keys-h">
      <h2 id="keys-h">Signing in</h2>
      <p>${s.user.passkeys === 1 ? '1 passkey' : `${s.user.passkeys} passkeys`}. Passkeys saved to iCloud Keychain or Google Password Manager follow you to your other devices on their own. For a device that doesn’t share them, add one there.</p>
      <div class="acct-row"><button class="btn ghost" data-a="linknew">Sign in on another device</button>${canPasskey() ? '<button class="btn ghost" data-a="add">Add a passkey on this device</button>' : ''}<button class="btn ghost" data-a="newcode">New recovery code</button></div>
      ${s.link ? `<div class="acct-code acct-link" role="status">
        <p>On your other device, open crossmin.app → Account → “Use a code from another device”, and type:</p>
        <p class="code">${esc(s.link.code)}</p>
        <p class="acct-small">Works once, until ${new Date(s.link.expires).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Only type it on your own device: Crossmin will never ask you for it.</p>
      </div>` : ''}
    </section>
    <section class="acct-card" aria-labelledby="friends-h">
      <h2 id="friends-h">Friends</h2>
      ${friends}
    </section>
    <section class="acct-card" aria-labelledby="data-h">
      <h2 id="data-h">Your data</h2>
      <p>See exactly what’s stored, or erase it all. Deleting is immediate and can’t be undone. Your progress on this device stays.</p>
      <div class="acct-row"><button class="btn ghost" data-a="export">Download my data</button><button class="btn ghost" data-a="logout">Sign out</button><button class="btn ghost danger" data-a="delete">Delete account</button></div>
      <p class="acct-small"><a href="#/privacy">How Crossmin handles your data</a></p>
    </section>`;
}

// Mounts the page into el; returns nothing. Re-renders in place as things change.
export function mountAccount(el, { daily } = {}) {
  state.daily = daily;
  const draw = () => { el.innerHTML = pageHtml(); if (state.view === 'out') mountHumanCheck(el); };
  const set = (patch) => { state = { ...state, ...patch }; draw(); };
  // Friends, today's board, and your invite link (loaded after the account itself).
  const loadFriends = async () => {
    try {
      const [f, r] = await Promise.all([api('friends'), daily ? api('friends/results', { puzzle: daily }) : { results: [] }]);
      if (state.view === 'in') set({ friends: f.friends, friendCode: f.code, board: r.results });
    } catch (e) {
      if (state.view === 'in') set({ friends: [], board: [], friendCode: '' });
      if (e.status !== 401) toast(e.message);
    }
  };
  const signedIn = (user, code = null, recovered = false) => {
    syncName(user);
    setSignedIn(true);
    set({ view: 'in', user, code, recovered, friends: null });
    syncNow().finally(loadFriends); // bring this device's progress into the account, then show friends' times
  };
  const signedOut = (patch = {}) => { setSignedIn(false); set({ view: 'out', user: null, code: null, link: null, friends: null, board: null, ...patch }); };
  // An invite link opened in this tab: find out whose it is.
  const inviteCode = sessionStorage.getItem('crossmin:invite');
  if (inviteCode && state.invite?.code !== inviteCode) {
    api('friends/invite', { code: inviteCode }).then((r) => set({ invite: { code: inviteCode, name: r.name } }), (e) => { sessionStorage.removeItem('crossmin:invite'); toast(e.message); });
  }
  const load = async () => {
    set({ view: 'loading' });
    try {
      const me = await api('me');
      const { user } = me;
      syncName(user);
      state.turnstile = me.turnstile; // the human check's public key, kept for after a sign-out
      if (user) { setSignedIn(true); set({ view: 'in', user }); loadFriends(); } else signedOut(); // an unsaved code stays on screen if signed in
    } catch (e) { set({ view: 'error', error: e.message }); }
  };
  let busy = false;
  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-a]');
    const a = btn?.dataset.a;
    if (!a || busy) return;
    const val = (id) => el.querySelector(`#${id}`)?.value ?? '';
    busy = true;
    btn.setAttribute('aria-busy', 'true');
    try {
      if (a === 'retry') await load();
      else if (a === 'create') {
        const name = cleanName(val('acct-name'));
        if (!name) { toast('Pick a name first.'); el.querySelector('#acct-name')?.focus(); return; }
        if (state.turnstile && !turnstileToken) { toast('Finish the “are you human” check first.'); return; }
        const started = api('register/options', { name, turnstile: turnstileToken });
        resetHumanCheck();
        const { flow, options } = await started;
        const response = await createPasskey(options).catch((err) => { throw new Error(passkeyError(err)); });
        const r = await api('register/verify', { flow, response });
        signedIn(r.user, r.recoveryCode);
        el.querySelector('[data-code]')?.scrollIntoView({ block: 'center' });
      } else if (a === 'login') {
        const { flow, options } = await api('login/options', {});
        const response = await usePasskey(options).catch((err) => { throw new Error(passkeyError(err)); });
        try {
          signedIn((await api('login/verify', { flow, response })).user);
          toast(`Welcome back, ${state.user.name}.`);
        } catch (err) {
          // A passkey for a deleted account: ask the password manager to forget it, where browsers support that.
          if (err.status === 404) PublicKeyCredential.signalUnknownCredential?.({ rpId: location.hostname, credentialId: response.id }).catch(() => {});
          throw err;
        }
      } else if (a === 'recover') {
        const r = await api('recover', { code: val('acct-code') });
        signedIn(r.user, r.recoveryCode, true);
      } else if (a === 'link') {
        signedIn((await api('link/use', { code: val('acct-link') })).user);
        toast(`Signed in as ${state.user.name}.`);
      } else if (a === 'linknew') {
        set({ link: await api('link/new', {}) });
        el.querySelector('.acct-link')?.scrollIntoView({ block: 'center' });
      } else if (a === 'add') {
        const { flow, options } = await api('passkeys/options', {});
        const response = await createPasskey(options).catch((err) => { throw new Error(passkeyError(err)); });
        set({ user: (await api('passkeys/verify', { flow, response })).user, recovered: false });
        toast('Passkey added.');
      } else if (a === 'copy') {
        await navigator.clipboard.writeText(state.code).then(() => toast('Copied. Paste it somewhere safe.'), () => toast('Couldn’t copy. Write it down instead.'));
      } else if (a === 'saved') set({ code: null });
      else if (a === 'newcode') {
        if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'Old code stops working. Sure?'; return; }
        set({ code: (await api('recovery-code', {})).recoveryCode, recovered: false });
        el.querySelector('[data-code]')?.scrollIntoView({ block: 'center' });
      } else if (a === 'rename') {
        const name = cleanName(val('acct-name'));
        if (!name) { toast('Your name can’t be empty.'); return; }
        const { user } = await api('name', { name });
        syncName(user);
        set({ user });
        toast('Name saved.');
      } else if (a === 'export') {
        const data = await api('export');
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: 'crossmin-account.json' });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      } else if (a === 'invite-accept') {
        const { friend } = await api('friends/add', { code: state.invite.code });
        sessionStorage.removeItem('crossmin:invite');
        set({ invite: null });
        toast(`You and ${friend.name} are friends now.`);
        loadFriends();
      } else if (a === 'board-all') set({ showAll: !state.showAll });
      else if (a === 'friends-all') set({ showFriends: !state.showFriends });
      else if (a === 'invite-dismiss') {
        sessionStorage.removeItem('crossmin:invite');
        set({ invite: null });
      } else if (a === 'unfriend') {
        if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'Tap again to remove'; return; }
        await api('friends/remove', { id: btn.dataset.id });
        loadFriends();
      } else if (a === 'invite-share') {
        const url = `${location.origin}/#/friend/${state.friendCode}`;
        const text = `Be my friend on Crossmin, the daily crossword, and let’s compare times.`;
        if (navigator.share) await navigator.share({ text, url }).catch(() => {});
        else await navigator.clipboard.writeText(`${text} ${url}`).then(() => toast('Invite link copied.'), () => toast('Couldn’t copy. Select the link and copy it.'));
      } else if (a === 'invite-new') {
        if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'Old link stops working. Sure?'; return; }
        set({ friendCode: (await api('friends/code', {})).code });
        toast('New invite link ready.');
      } else if (a === 'logout') {
        await api('logout', {});
        signedOut();
        toast('Signed out.');
      } else if (a === 'delete') {
        if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'Tap again to delete for good'; return; }
        await api('delete', {});
        signedOut();
        toast('Account deleted. Everything about it is gone.');
      }
    } catch (err) {
      if (err.status === 401) { signedOut(); toast('You were signed out. Sign in again.'); }
      else toast(err.message);
    } finally {
      busy = false;
      btn.removeAttribute('aria-busy');
    }
  });
  // Enter in a field presses its button.
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('input')) return;
    e.preventDefault();
    el.querySelector({ 'acct-code': '[data-a="recover"]', 'acct-link': '[data-a="link"]', 'acct-name': state.view === 'in' ? '[data-a="rename"]' : '[data-a="create"]' }[e.target.id])?.click();
  });
  load();
}
