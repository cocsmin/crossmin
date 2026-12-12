// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The reader's guide (#/help): how to play, how the app works, and crossword tips for new solvers.

// Each topic: [id, heading, html]. Static text written here, nothing from outside, so it's safe to insert as HTML.
const TOPICS = [
  ['basics', 'Filling in a grid', `
    <p>Tap a square to start. The highlighted row or column is the word you're on, and its clue sits in the bar under the grid.</p>
    <ul>
      <li><b>Switch direction:</b> tap the same square again, or tap the clue bar.</li>
      <li><b>Next or previous clue:</b> the arrows on either side of the clue bar.</li>
      <li><b>Mistakes:</b> just type over them, or use the delete key. There's no limit on tries.</li>
      <li><b>On a computer:</b> type letters, Backspace to delete, Space to switch direction, Tab or Enter for the next clue (Shift goes back), and the arrow keys to move.</li>
    </ul>
    <p>When every square is full, <b>Check</b> lights up. It marks wrong letters in red so you can fix them. Fill the grid correctly and it's solved.</p>`],
  ['hints', 'Hints, Check and Reveal', `
    <p>Stuck? Tap the <b>light bulb</b> next to the clue. Hints are unlimited and nobody's counting but you.</p>
    <ol>
      <li><b>Nudge me:</b> a second, easier clue appears under the first. It comes at the answer from another side: a phrase it completes, a second meaning, a sound-alike.</li>
      <li><b>Show a letter:</b> fills one square of the word.</li>
      <li><b>Show the word:</b> fills the whole word.</li>
    </ol>
    <p><b>Check this word</b> marks any wrong letters in just that word.</p>
    <p>The <b>⋯ menu</b> on a puzzle can check or reveal a single square, a word or the whole grid, and <b>Start over</b> clears everything, timer included.</p>`],
  ['front', 'What’s on the front page', `
    <ul>
      <li><b>The daily:</b> a new 7×7 every day. It comes out at midnight where you are.</li>
      <li><b>Stella:</b> a bigger 9×9, also new every day, for when one isn't enough.</li>
      <li><b>Specials:</b> themed puzzles on some days, like Night Sky or Winter Holidays.</li>
      <li><b>From the archive:</b> every earlier daily and Stella. Missed one? Play it any time.</li>
      <li><b>Your record:</b> how many you've solved, your streak and your best time.</li>
    </ul>
    <p>Puzzles for days that haven't come yet stay locked. No peeking!</p>`],
  ['collections', 'Collections', `
    <p>The <b>Collections</b> tab holds folders, and each folder holds series: runs of puzzles on one subject, like video games or horror films. Play them any time, in any order, as many as you like.</p>
    <p>Many series are <b>criss-cross</b> puzzles: every answer is on theme, and the gaps between words are open page instead of black squares. Some series wear their own look.</p>
    <p>Folders marked <b>Soon</b> are still being built.</p>`],
  ['sky', 'Your sky: constellations and the almanac', `
    <p>Every puzzle you solve becomes a <b>constellation</b>, drawn from the shape of your finished grid. It's named after the puzzle's star answer:</p>
    <ul>
      <li><b>Major</b> if you solved it with no hints and no reveals.</li>
      <li><b>Minor</b> if you used some. Still a constellation, still yours.</li>
    </ul>
    <p>In <b>night</b> mode your latest constellations hang in the sky above the front page. In <b>paper</b> mode each solve prints a newspaper clipping with its star chart.</p>
    <p>The <b>almanac</b> on the front page keeps every one you've earned, newest first. Tap a chart to open its puzzle again.</p>
    <p>Because a constellation is named after an answer, its name is never included when you share.</p>`],
  ['record', 'Streaks, solves and best time', `
    <ul>
      <li><b>Streak:</b> how many days in a row you've solved the daily 7×7. Today's daily doesn't break it until the day is over.</li>
      <li><b>Solved:</b> every daily and Stella you've finished.</li>
      <li><b>Best time:</b> your fastest daily 7×7.</li>
    </ul>
    <p>The timer only runs while the puzzle is on screen. You can hide it in Settings, but it keeps counting.</p>`],
  ['challenge', 'Challenge your friends', `
    <p>After a solve, tap <b>Challenge a friend</b>. It sends a little picture of the grid's shape (never a letter), your time, how many hints you used, and a link.</p>
    <p>Your friend opens the link and sees the time to beat. When they finish, the results show who was faster, and they can send theirs straight back. Their times are kept on your phone, so a puzzle's results always show everyone who challenged you on it.</p>
    <p>Type the name your friends see in the box after a solve, or set it on your <a href="#/account">account</a>. Challenges work on trust: they're for friends, not for a leaderboard.</p>
    <p><b>With an account</b>, add friends with your invite link (Account › Friends). Your times show up for each other automatically: on the account page for today's daily, and after every solve. Friends see your times and hints, never your letters.</p>
    <p>On the shared grid, ⬜ is a square you got yourself and 🟨 is one a hint or reveal filled in.</p>`],
  ['settings', 'Looks, sounds and settings', `
    <ul>
      <li><b>Look:</b> Paper is a newsprint front page. Night is the same paper under a starry sky. Auto follows your phone's light or dark mode.</li>
      <li><b>Autocheck:</b> marks wrong letters as you type, if you'd rather know straight away.</li>
      <li><b>Skip filled squares:</b> typing jumps over letters you already have.</li>
      <li><b>Sounds:</b> a soft pencil tick on paper, little bells at night. Made live in your browser, no recordings.</li>
      <li><b>Haptics:</b> a tiny buzz on key presses, on phones that allow it (most Androids; iPhones don't let websites buzz).</li>
    </ul>`],
  ['phone', 'On your phone', `
    <p>Crossmin can live on your home screen and open like an app. Use <b>Add to home screen</b> at the bottom of the front page for steps for your browser.</p>
    <ul>
      <li>It <b>works offline</b>: puzzles are saved on your phone the first time Crossmin loads.</li>
      <li>The <b>screen stays awake</b> while you're solving, and lets your phone sleep again after a few quiet minutes.</li>
      <li>New versions install themselves. If one arrives mid-puzzle, it waits until you leave the puzzle.</li>
    </ul>`],
  ['tips', 'Crossword tips for new solvers', `
    <p>Crosswords have a few house rules. Once you know them, clues get a lot friendlier.</p>
    <ul>
      <li><b>Start with fill-in-the-blanks.</b> Clues with a blank, like “Bread and ___”, are usually the easiest way in.</li>
      <li><b>Use the crossings.</b> A letter from a crossing word is often all you need. Small grids cross a lot, so one answer unlocks the next.</li>
      <li><b>The clue matches the answer’s form.</b> A clue in the past tense (“Walked”) wants a past-tense answer, and a plural clue wants a plural one.</li>
      <li><b>A question mark means wordplay.</b> Expect a pun or a second meaning, not the obvious reading.</li>
      <li><b>Short forms ask for short forms.</b> If the clue says “for short”, “informally” or uses an abbreviation, the answer is shortened too.</li>
      <li><b>“In Spanish”, “in French”</b> and the like ask for a word in that language.</li>
      <li><b>Quotation marks</b> mean something said out loud, like “Ouch!” or “No way!”.</li>
      <li><b>Stuck for a while?</b> Take a nudge. That's what they're for.</li>
    </ul>`],
  ['data', 'Your progress and privacy', `
    <p>Your progress, settings and challenges are saved in this browser. There are no ads and nothing tracks you; visits are only counted anonymously.</p>
    <p>An <a href="#/account">account</a> is optional. Signed in, your progress and streak follow you to every device. It stores a name you pick, your passkey and your puzzle saves, never an email or password, and you can download or delete it any time. The <a href="#/privacy">privacy page</a> has every detail.</p>
    <ul>
      <li>Without an account, clearing your browser's data for this site erases your progress.</li>
      <li>On iPhone, the home-screen app and Safari keep <b>separate</b> progress. Pick one and stick with it.</li>
    </ul>`],
  ['problem', 'Found a problem?', `
    <p>A clue that's wrong, unfair or gives the game away, or something that doesn't work? Email Cosmin at <a href="mailto:hello@crossmin.app?subject=Crossmin">hello@crossmin.app</a> with the puzzle and the clue, and it'll be fixed. Ideas and kind words are welcome too.</p>`],
];

export const helpHtml = () => `
  <header class="col-head help-head">
    <span class="label">Reader’s guide</span>
    <h1>How Crossmin works</h1>
    <p>Everything about the puzzles, the hints, your sky and playing with friends.</p>
  </header>
  <nav class="help-toc" aria-label="Topics">${TOPICS.map(([id, h]) => `<button data-jump="${id}">${h}</button>`).join('')}</nav>
  <div class="help">${TOPICS.map(([id, h, body]) => `<section id="help-${id}" aria-labelledby="help-${id}-h"><h2 id="help-${id}-h" tabindex="-1">${h}</h2>${body}</section>`).join('')}</div>`;
