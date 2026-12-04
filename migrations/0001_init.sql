-- PokerMans server schema v1. Never edit an applied migration; add 0002_... instead.
CREATE TABLE players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);

CREATE TABLE auth_sessions (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('player', 'admin')),
  player_id TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX auth_sessions_player ON auth_sessions(player_id);

CREATE TABLE login_failures (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start TEXT NOT NULL
);

-- One game save per player: gzip JSON split into chunks (D1 values max out near 2 MB).
CREATE TABLE saves (
  player_id TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  size INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  summary TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE save_chunks (
  player_id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (player_id, rev, idx)
);

-- Uploaded study files (original photos/PDFs), stored once each.
CREATE TABLE files (
  player_id TEXT NOT NULL,
  id TEXT NOT NULL,
  size INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (player_id, id)
);
CREATE TABLE file_chunks (
  player_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (player_id, file_id, idx)
);

-- Gifts from the admin, applied by the player's app on its next sync.
CREATE TABLE grants (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('rp', 'pack')),
  amount INTEGER NOT NULL,
  pack_def_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  applied_at TEXT
);
CREATE INDEX grants_player ON grants(player_id);
