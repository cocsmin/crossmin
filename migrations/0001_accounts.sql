-- Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
-- Accounts: as little as possible. No email, no password, no IP addresses.
-- Times are milliseconds since 1970. IDs and keys are base64url text.

CREATE TABLE users (
  id TEXT PRIMARY KEY,            -- random, also the passkey's user handle
  name TEXT NOT NULL,             -- display name, not unique
  created INTEGER NOT NULL,
  last_seen INTEGER NOT NULL      -- for deleting accounts unused for 2 years
);

CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,            -- credential ID from the authenticator
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,       -- the public half only; useless without the device
  counter INTEGER NOT NULL,
  transports TEXT,                -- JSON array, a hint for the browser
  created INTEGER NOT NULL,
  last_used INTEGER
);
CREATE INDEX passkeys_user ON passkeys(user_id);

-- Ways back in when a passkey is lost. kind 'code' = recovery code (SHA-256 of it, never the code).
-- Room for kind 'email' later: a one-time link sent by mail would land in the same "recovered" path.
CREATE TABLE recovery (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  secret_hash TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL
);
CREATE INDEX recovery_user ON recovery(user_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,    -- SHA-256 of the cookie value, never the value
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- One-time passkey challenges, valid 5 minutes, deleted when used.
CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  kind TEXT NOT NULL,             -- 'register' | 'login' | 'add' | 'link' (device code: challenge holds its SHA-256)
  user_id TEXT,
  name TEXT,
  expires INTEGER NOT NULL
);
