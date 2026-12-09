# Crossmin

A tiny daily crossword for me and my friends. No ads, no daily limit, and hints whenever you want them.

**Play it:** https://cocsmin.github.io/crossmin/

![Crossmin](icons/og.png)

## Why

Every crossword app I tried either made me pay for hints or had none at all. When I'm stuck on a Mongolian desert, I want a nudge, not a paywall and a Google search. So I built my own.

## What it does

- **A new 5×5 every day**, an archive of past days, and themed specials.
- **A hint ladder on every clue.** First an easier second clue, then one letter, then the whole word. Unlimited, no shame.
- Check or reveal a square, a word or the whole grid, optional autocheck, a timer, streaks and best times.
- **Two looks.** *Paper* is a newsprint front page, with a red rubber stamp when you finish. *Night* is the same newspaper under a starry sky. The black squares are windows onto the stars, and every puzzle you solve draws a constellation named after its star answer (*Emcee Major* with no hints, *Emcee Minor* with some).
- **Made for phones.** Custom keyboard, safe-area aware, installable to the home screen, works offline.
- Progress lives in your browser's local storage. No accounts, no tracking, no server.

## How it's built

- Plain HTML, CSS and JavaScript modules. No framework, no build step, hosted on GitHub Pages.
- Grids are made ahead of time by `tools/generate.mjs`: a backtracking filler (most-constrained slot first, weighted shuffle, seeded per date) over Spread the Wordlist, weighted towards everyday words so the fill isn't crosswordese.
- Clues were written with Claude (in Claude Code) into `data/clues.txt`. Each answer has a clue, an easier nudge and a short note shown after you solve. `tools/build.mjs` turns grids and clues into [ipuz](http://ipuz.org/) files and refuses to build if a clue gives its answer away.
- No AI runs on the site and there are no API keys anywhere in it.

```
js/game.js    puzzle engine (no DOM), covered by tests/game.test.mjs
js/play.js    puzzle screen: grid, clue bar, keyboard, hints, solve moment
js/main.js    router and front page
js/sky.js     starfield, shooting stars, constellations
js/ui.js      sheets, icons, theme switch
sw.js         offline cache
```

## Running it locally

```
python3 -m http.server 8000
```

Open http://localhost:8000. Add `?today=2026-12-20` to the URL to see the front page as it will look on another day.

## Making more puzzles

```
node tools/generate.mjs --from 2027-01-01 --count 31   # makes grids in tools/drafts/, lists answers with no clue yet
# add the missing answers to data/clues.txt:  ANSWER | clue | nudge | note
node tools/build.mjs                                     # writes puzzles/*.ipuz and puzzles/index.json
npm test
```

A themed puzzle is a JSON file in `data/themed/` with `date`, `slug`, `title`, `theme`, `rows` (the filled grid, `#` for black squares) and optional `featured` (the answer the solve constellation is named after) and `clues` that override the bank for that puzzle only: `{ "ANSWER": { "clue": "...", "nudge": "...", "about": "..." } }`.

## Copyright

© 2026 Cosmin Secrier. All rights reserved.

The source is public so you can see how Crossmin is built, but the code, puzzles, clues and artwork may not be copied, reused or redistributed without permission. See [LICENSE](LICENSE). The fonts and word lists belong to their authors, see [CREDITS.md](CREDITS.md).
