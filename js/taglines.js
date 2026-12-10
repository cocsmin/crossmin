// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The line under the masthead: one a day, the same for everyone. All 100 show once, in a shuffled order, before any
// repeats; each 100-day cycle shuffles again. Special days replace the daily line. Every line fits on one line on a
// 320px phone (tests check the length; widths were measured in the real font).

export const TAGLINES = [
  "Hints whenever you want them",
  "Down for anything. Across too.",
  "The answer is probably EMU",
  "Black squares are just resting",
  "Warning: may cause vocabulary",
  "Made with love and a thesaurus",
  "Fill in the blanks. All of them.",
  "I’d tell you a joke, but it’s 4 down",
  "Ink is for the brave",
  "Your brain called. It said thanks.",
  "ERA, ORE, ALOE: old friends",
  "Today’s forecast: scattered vowels",
  "Squares: 49. Regrets: 0.",
  "Every letter pulls its weight",
  "Wrong letters build character",
  "Check isn’t cheating. Probably.",
  "A nudge never hurt anybody",
  "The grid believes in you",
  "Vowels are on the house",
  "Consonants sold separately",
  "One down, plenty to go",
  "Proudly grid-locked",
  "A clue a day keeps boredom away",
  "Q without U? We’ve seen things.",
  "The dictionary is jealous",
  "Wordplay is the best play",
  "Hug a lexicographer today",
  "Unlimited hints. Limited excuses.",
  "Reveal is not a crime",
  "Nobody saw that typo",
  "Somewhere, a vowel misses you",
  "Mood: three letters, starts with Y",
  "To clue or not to clue",
  "All the world’s a grid",
  "Words, words, words. Hamlet gets it.",
  "Elementary, my dear solver",
  "Brevity is the soul of seven by seven",
  "Black and white and filled all over",
  "Extra! Extra! Fill all about it!",
  "Keep calm and fill on",
  "If at first you don’t succeed, nudge",
  "Fruit flies like a banana",
  "My crossword got angry. Very cross.",
  "I told a chemistry joke. No reaction.",
  "Whiteboards are re-markable",
  "Parallel lines never meet. So sad.",
  "Never trust atoms. They make up stuff.",
  "I’m on a seafood diet. I see words.",
  "Dad joke loading… please wait",
  "This tagline is a work in progress",
  "Puns: the highest form of fun",
  "I lost my thesaurus. Words fail me.",
  "The pen is mightier. The pencil, wiser.",
  "Time flies when you’re having puns",
  "I’d make a pun, but it’d be a stretch",
  "Crosswords: cross outside, soft inside",
  "Press any letter to continue",
  "Achievement unlocked: one more word",
  "Player 2 has joined the grid",
  "No microtransactions. Just letters.",
  "Daily quest available",
  "New high score: your vocabulary",
  "Save game? Already done.",
  "Respawning tomorrow at midnight",
  "Boss fight: the last square",
  "Just one more puzzle. Sure.",
  "GG, well solved",
  "Fast travel to 7 Across",
  "The real treasure was the words",
  "Loading tip: vowels are useful",
  "Speedrun tip: read the clue",
  "No grinding. Unless it’s coffee.",
  "In a world… of seven by seven",
  "Based on a true story. Mostly.",
  "Plot twist: it was EMU all along",
  "Stay for the post-credits clue",
  "The sequel comes out tomorrow",
  "Directed by a black square",
  "Coming soon to a grid near you",
  "Spoiler alert: you solve it",
  "And the award for best word goes to…",
  "Popcorn optional. Pencils too.",
  "Every grid has a happy ending",
  "Written in the stars. Literally.",
  "Shoot for the moon. Land on a vowel.",
  "Every solve is a new star",
  "Stargazing, but with words",
  "Make a wish on 1 Across",
  "Hot off the press, cool on the brain",
  "Today’s edition: zero bad news",
  "Late edition for early birds",
  "Read all about it. Then fill it in.",
  "You showed up. That’s half of it.",
  "Take your time. The grid will wait.",
  "No wrong answers. Except those.",
  "Good morning, clever human",
  "Coffee first, then 1 Across",
  "Built by a human, clued with care",
  "No ads. Just you and the words.",
  "Go on, you know this one"
];

// MM-DD -> line. 10 December is Crossmin's birthday (the day it went public at crossmin.app).
export const SPECIAL = {
  "01-01": "New year, new words",
  "01-17": "Happy birthday, Alexandra! ♡",
  "02-14": "Roses are red, vowels are few",
  "04-01": "Every clue today is true. Honest.",
  "07-17": "Happy birthday, Cosmin! He made this.",
  "10-31": "Spooky squares, scary clues",
  "12-10": "Happy birthday to us! Thanks for solving.",
  "12-24": "All is calm, all is grid",
  "12-25": "Merry Christmas, clever one",
  "12-31": "Last grid of the year. Make it count."
};

const mulberry32 = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
function order(cycle) {
  const idx = TAGLINES.map((_, i) => i), rand = mulberry32(0x5eed + cycle * 7919);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}

// iso: the local date as YYYY-MM-DD.
export function taglineFor(iso) {
  const special = SPECIAL[iso.slice(5)];
  if (special) return special;
  const [y, m, d] = iso.split('-').map(Number);
  const day = Math.floor(Date.UTC(y, m - 1, d) / 864e5);
  const cycle = Math.floor(day / TAGLINES.length), pos = day % TAGLINES.length;
  let pick = order(cycle)[pos];
  // Where one shuffle meets the next, never show the same line two days running.
  if (pos === 0 && pick === order(cycle - 1)[TAGLINES.length - 1]) pick = order(cycle)[1];
  else if (pos === 1 && order(cycle)[0] === order(cycle - 1)[TAGLINES.length - 1]) pick = order(cycle)[0];
  return TAGLINES[pick];
}
