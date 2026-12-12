// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The privacy page (#/privacy). Static text written here, safe to insert as HTML.
// Keep it true: every promise here is enforced in worker/index.js, migrations/ and wrangler.jsonc.
export const PRIVACY_UPDATED = '12 December 2026 (anonymous visit counts added)';

const SECTIONS = [
  ['short', 'The short version', `
    <ul>
      <li>No ads, no tracking of you, no selling or sharing of data. Ever. Visits are only counted anonymously (see below).</li>
      <li>Without an account, nothing about you leaves your device.</li>
      <li>An account stores a name you pick, what’s needed to sign you in, and your puzzle saves so your progress follows you. No email, no password, no phone number.</li>
      <li>Friends you add see your name and your times and hints on puzzles. Nobody else does.</li>
      <li>You can download or delete your account whenever you like, from the account page.</li>
    </ul>`],
  ['who', 'Who is responsible', `
    <p>Crossmin is made by Cosmin Secrier, a private person in Denmark, who is the data controller for it. Questions or requests: <a href="mailto:hello@crossmin.app?subject=Privacy">hello@crossmin.app</a>.</p>`],
  ['device', 'Without an account', `
    <p>Your progress, streak, settings, name for challenge links and saved challenges are kept in your browser’s storage on your device. Unless you’re signed in, they are never sent to Crossmin. Clearing your browser’s data for this site erases them.</p>
    <p>Like every website, crossmin.app is delivered by a network, here Cloudflare. To send you the pages and protect the site from attacks, Cloudflare’s network briefly processes technical data such as your IP address and browser type. Crossmin keeps no logs of visits. Cloudflare shows Crossmin only totals, such as the number of visits per day, with no way to identify anyone.</p>`],
  ['account', 'With an account', `
    <p>Accounts are optional. When you create one, Crossmin stores:</p>
    <ul>
      <li><b>Your name</b>, as you typed it, and a random account ID.</li>
      <li><b>Your passkeys:</b> each one’s ID and <i>public</i> key, a counter, and when it was added and last used. The private part of a passkey never leaves your device; the public part can’t be used to sign in.</li>
      <li><b>Your recovery code</b>, only in scrambled form (a SHA-256 hash). Crossmin can’t read it back.</li>
      <li><b>Your sign-ins:</b> for each signed-in device, a scrambled sign-in token with its start and expiry dates.</li>
      <li><b>When you last used your account</b>, to delete forgotten accounts (see below).</li>
      <li><b>Your puzzle saves</b>, while you’re signed in: for each puzzle you play, the letters you’ve entered, hints used, your time, and when you solved it. This is what lets your progress and streak follow you between devices.</li>
      <li><b>Your friends:</b> who you’re friends with, and your invite link’s code.</li>
    </ul>
    <p>Crossmin does <b>not</b> store your email, a password, your phone number, your IP address or your location.</p>
    <p><b>What friends see:</b> your name, and for each puzzle you’ve solved, your time and how many hints you used. Never your letters, and nobody who isn’t your friend. Friendships go both ways, and you can remove a friend any time.</p>
    <p>To stop people guessing sign-in codes, the number of sign-in attempts from one IP address is counted for one minute, in memory only. The address isn’t saved.</p>
    <p>To stop bots creating accounts in bulk, the sign-up form runs <a href="https://www.cloudflare.com/turnstile-privacy-policy/">Cloudflare Turnstile</a>, a check that you’re a person. It runs in Cloudflare’s own frame on the page and looks at technical signals from your browser for that one check. Crossmin receives only a pass or fail, and Cloudflare doesn’t use the check for advertising.</p>`],
  ['why', 'Why, and on what legal basis', `
    <ul>
      <li>Your account data is used only to give you the account you asked for: signing you in, showing your name, keeping your progress in step across devices, and showing your times to the friends you added. The legal basis is performing that agreement with you (GDPR article 6(1)(b)).</li>
      <li>Counting sign-in attempts and the human check on sign-up protect everyone’s accounts and keep the service running. The legal basis is Crossmin’s legitimate interest in keeping accounts safe (article 6(1)(f)).</li>
    </ul>
    <p>No data is used for advertising, profiling or automated decisions, and none is sold or given to anyone else.</p>`],
  ['visits', 'Visit counts', `
    <p>To know roughly how many people play, Crossmin uses Cloudflare Web Analytics. It counts page visits and how fast pages load, as totals. It sets no cookies, doesn’t use your IP address to follow you, and can’t tell who you are or link one visit to the next.</p>`],
  ['cookies', 'Cookies', `
    <p>Crossmin sets one cookie, <code>__Host-cm_session</code>, and only while you’re signed in. It keeps you signed in, can only be read by crossmin.app, and expires 60 days after you last used it, or when you sign out. Because it’s strictly necessary for a service you asked for, no cookie banner is needed. There are no tracking or advertising cookies. The human check on the sign-up form is run by Cloudflare in its own frame, under Cloudflare’s Turnstile privacy policy.</p>`],
  ['where', 'Where your data lives, and who handles it', `
    <p>Crossmin runs on <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a>, which acts as Crossmin’s data processor under its <a href="https://www.cloudflare.com/cloudflare-customer-dpa/">data processing agreement</a>. The account database is restricted to the <b>European Union</b>: it’s stored and processed there only. Cloudflare is a US company; where its network handles a request outside the EU, that transfer is covered by the EU–US Data Privacy Framework and the EU’s standard contractual clauses.</p>`],
  ['how-long', 'How long it’s kept', `
    <ul>
      <li><b>Your account:</b> until you delete it. Accounts nobody has used for 2 years are deleted automatically.</li>
      <li><b>Sign-ins:</b> 60 days after last use. Using your recovery code signs out every other device. Passkey prompts and device codes (for signing in on an old phone or computer): 5 minutes, device codes stored only scrambled.</li>
      <li><b>After you delete:</b> gone from the database at once. Cloudflare keeps database backups for up to 7 days, so a copy can exist that long before it disappears for good.</li>
    </ul>`],
  ['rights', 'Your rights', `
    <p>Under the GDPR you can:</p>
    <ul>
      <li><b>See and take your data:</b> “Download my data” on the account page gives you everything stored, as a file.</li>
      <li><b>Correct it:</b> change your name on the account page; remove friends there too.</li>
      <li><b>Erase it:</b> “Delete account” removes everything at once.</li>
      <li><b>Object or restrict:</b> write to <a href="mailto:hello@crossmin.app?subject=Privacy">hello@crossmin.app</a>. You’ll get an answer within a month.</li>
      <li><b>Complain:</b> to the Danish Data Protection Agency, <a href="https://www.datatilsynet.dk/">Datatilsynet</a>, or the authority where you live.</li>
    </ul>`],
  ['age', 'Age', `
    <p>Accounts are for people aged 13 and up. Anyone can play without one.</p>`],
  ['security', 'Security', `
    <p>Signing in uses passkeys, which can’t be phished or reused on other sites, so there are no passwords to leak. Recovery codes and sign-in tokens are stored only in scrambled form, every connection is encrypted, and the site’s code is public to read. If a breach ever puts your data at risk, Crossmin will tell Datatilsynet within 72 hours and tell you if you’re affected.</p>`],
  ['changes', 'Changes', `
    <p>If this page changes in a way that matters, the app will say so. Last updated ${PRIVACY_UPDATED}.</p>`],
];

export const privacyHtml = () => `
  <header class="col-head help-head">
    <span class="label">Privacy</span>
    <h1>Your data on Crossmin</h1>
    <p>What’s stored, why, for how long, and how to take it back. Last updated ${PRIVACY_UPDATED}.</p>
  </header>
  <div class="help">${SECTIONS.map(([id, h, body]) => `<section id="privacy-${id}" aria-labelledby="privacy-${id}-h"><h2 id="privacy-${id}-h" tabindex="-1">${h}</h2>${body}</section>`).join('')}</div>`;
