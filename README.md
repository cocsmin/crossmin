# Crossmin

A daily crossword for me and my friends. No ads, no daily limit, and hints whenever you want them.

**Play it:** https://crossmin.app/

![Crossmin](icons/og.png)

## Why

Every crossword app I tried either made me pay for hints or had none at all. When I'm stuck on a Mongolian desert, I want a nudge, not a paywall and a Google search. So I built my own.

## What it does

- **A new 7×7 every day**, plus **Stella**, a bigger 9×9 daily for when one isn't enough. An archive of past days, and themed specials.
- **Collections**: series of puzzles on one subject (Wish Upon a Grid for Genshin Impact, Off the Hook for Dead by Daylight, Jump Squares for horror films, more to come), kept in folders like Games and Movies & TV shows. Tap a folder to see its series; folders still being built (Food, Music, Books and more) say so. Play them any time, as many as you like. Some are criss-cross grids where every answer is on theme, packed so each word gets letters from the words crossing it. A series can wear its own look.
- **A hint ladder on every clue.** First an easier second clue, then one letter, then the whole word. Unlimited, no shame.
- **A Check button** that marks wrong letters in red once you want to know. It lights up when the grid is full. Reveal a square, a word or the whole grid from the menu, plus optional autocheck, a timer, streaks and best times.
- **Notes after every solve**: a short fact about some of the answers.
- **Challenge a friend** after a solve: a spoiler-free picture of the grid's shape, your time and hints, and a link. Your result rides inside the link (`#/play/<id>?c=...`), so your friend sees the time to beat, and the results compare you when they finish. No server involved.
- **A reader's guide** (`#/help`, the ? button): how to play, hints, the sky and almanac, streaks, challenges and crossword tips for new solvers.
- **Two looks.** *Paper* is a newsprint front page, with a red rubber stamp when you finish and a newspaper clipping that prints your constellation as an almanac star chart. *Night* is the same newspaper under a starry sky. The black squares are dark windows with stars in them, and every puzzle you solve draws a constellation in the sky, named after its star answer (*Emcee Major* with no hints, *Emcee Minor* with some).
- **Sounds** made live with the Web Audio API: a pencil tick on paper, glass and little bells at night. No audio files.
- **Made for phones.** Custom keyboard, safe-area aware, installable to the home screen with steps for your exact browser, works offline.
- Progress lives in your browser's local storage. No accounts, no tracking, no server.

## How it's built

- Plain HTML, CSS and JavaScript modules. No framework, no build step, hosted on GitHub Pages.
- **Hard rule: no word appears in two dated puzzles (dailies, Stellas, themed specials) within 7 days of each other.** `tools/generate.mjs` blocks those words, even when crossings would form one by accident, and the test suite checks it. Generate dailies first, then Stellas.
- Grids are made ahead of time by `tools/generate.mjs`: a backtracking filler (most-constrained slot first, weighted shuffle, seeded per date) over Spread the Wordlist, weighted towards everyday words so the fill isn't crosswordese.
- Clues and notes were written with Claude (in Claude Code) into `data/clues.txt`. Each answer has a clue, a nudge and a short note shown after you solve. The nudge never repeats the clue in other words: it comes at the answer from another side (a phrase it completes, a second meaning, a sound-alike). `tools/build.mjs` turns grids and clues into [ipuz](http://ipuz.org/) files and refuses to build if a clue gives its answer away.
- No AI runs on the site and there are no API keys anywhere in it.

```
js/game.js    puzzle engine (no DOM), covered by tests/game.test.mjs
js/play.js    puzzle screen: grid, clue bar, keyboard, hints, solve moment
js/main.js    router and front page
js/sky.js     starfield, shooting stars, constellations, printed star charts
js/sound.js   synthesized sound effects
js/ui.js      sheets, icons, theme switch
js/challenge.js  challenge links: encode, check and keep friends' results
js/help.js    the reader's guide text
sw.js         offline cache
```

## Running it locally

```
python3 -m http.server 8000
```

Open http://localhost:8000. Add `?today=2026-12-20` to the URL to see the front page as it will look on another day. This only works on your own machine, so nobody can play ahead on the live site.

## Making more puzzles

```
node tools/generate.mjs --from 2027-01-01 --count 31 --bank-weight 6 --fresh-min 100   # 7x7 dailies in tools/drafts/, lists answers with no clue yet
# 7x7 dailies use only 4+ letter answers by default (corner-staircase squares that fill well); --min-len 3 brings back the old layouts
node tools/generate.mjs --from 2027-01-01 --count 31 --size 9 --kind stella --bank-weight 6 --fresh-min 100   # the 9x9 Stellas (after the dailies)
# add the missing answers to data/clues.txt:  ANSWER | clue | nudge | note
node tools/build.mjs                                     # writes puzzles/*.ipuz and puzzles/index.json
npm test
```

### Collections

```
# criss-cross: every answer is a theme word, crossing on shared letters (fits a 9x9 box by default).
# --extra lists looser on-theme linking words it may use sparingly to tie the grid together.
node tools/crisscross.mjs --slug genshin-impact --title "Domain Clear" --words "MELT,BLOOM,SWIRL,..." --extra "ORE,BOW,..."
# or a classic square grid of any size, with theme words planted among everyday fill
node tools/collection.mjs --slug video-games --size 9 --count 3 --words "MARIO,ZELDA,SONIC,..."
# add clues for the answers it lists (per puzzle under "clues", or in data/clues.txt)
node tools/build.mjs
```

A collection is one file, `data/collections/<slug>.json`:

- `slug`, `title` (can be a pun), `subtitle` (says plainly what it is, e.g. "Genshin Impact crosswords"), `blurb`
- `category`: which folder it sits in on the Collections tab (`Gaming` goes in Games, `Movies & TV` in Movies & TV shows). The folders themselves live in `data/categories.json`: `slug` (its page is `#/cat/<slug>`), `name`, `blurb`, the `categories` it holds, and a `soon` line shown while it is still empty. The build fails if a series' category isn't in exactly one folder.
- `unlisted: true`: the series is built and playable by direct link, but no folder shows it. For personal series whose rights holder hasn't given permission.
- `notice`: the small print under the series, e.g. the "unofficial, not affiliated" trademark line
- `puzzles`: each with `rows`, `answers`, `clues` (`{ "ANSWER": { "clue", "nudge", "about" } }`), optional `title`, `featured`, and `style: "freeform"` for criss-cross grids (the gaps between words show as open page instead of black squares)

The build writes `puzzles/<slug>-<n>.ipuz`, `puzzles/collections.json` and `puzzles/categories.json`. Use only names and facts from the source; no logos, art, lyrics or text copied from wikis.

### Themed specials

A themed puzzle is a JSON file in `data/themed/` with `date`, `slug`, `title`, `theme`, `rows` (the filled grid, `#` for black squares) and optional `featured` (the answer the solve constellation is named after) and `clues` that override the bank for that puzzle only: `{ "ANSWER": { "clue": "...", "nudge": "...", "about": "..." } }`.

## Copyright

© 2026 Cosmin Secrier. All rights reserved.

The source is public so you can see how Crossmin is built, but the code, puzzles, clues, notes and artwork may not be copied, reused or redistributed without permission. See [LICENSE](LICENSE). The fonts and word lists belong to their authors, see [CREDITS.md](CREDITS.md).
