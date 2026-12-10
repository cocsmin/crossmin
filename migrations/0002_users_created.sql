-- Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
-- The daily cap on new accounts counts users created in the last 24 hours.
CREATE INDEX users_created ON users(created);
