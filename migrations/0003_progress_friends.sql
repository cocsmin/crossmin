-- Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
-- Progress sync and friends. Only for signed-in players; signed-out play never reaches the server.

-- One row per account and puzzle: the cleaned save (letters, hints, time) plus a summary friends may see.
CREATE TABLE progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  puzzle_id TEXT NOT NULL,
  data TEXT NOT NULL,             -- JSON, re-serialised from validated fields only
  updated INTEGER NOT NULL,
  solved_at INTEGER,              -- null until solved
  secs INTEGER,                   -- solve time in whole seconds (friends see this)
  hints INTEGER,                  -- nudges + revealed squares (friends see this)
  PRIMARY KEY (user_id, puzzle_id)
);
CREATE INDEX progress_puzzle ON progress(puzzle_id, solved_at);

-- Your invite link's code. Anyone holding it can ask to be your friend; renewing it kills the old link.
CREATE TABLE friend_codes (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL
);

-- Friendships go both ways; stored once with a < b.
CREATE TABLE friends (
  a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  PRIMARY KEY (a, b),
  CHECK (a < b)
);
CREATE INDEX friends_b ON friends(b);
