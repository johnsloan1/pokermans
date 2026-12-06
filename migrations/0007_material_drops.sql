-- Study material the admin uploads for a player. It waits here until that
-- player's device picks it up and adds it to their library like their own
-- upload; the file bytes are deleted as soon as the device confirms.
CREATE TABLE IF NOT EXISTS material_drops (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  unit TEXT,
  note TEXT,
  file_count INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  ready_at TEXT,
  applied_at TEXT
);
CREATE INDEX IF NOT EXISTS material_drops_player ON material_drops(player_id);
CREATE TABLE IF NOT EXISTS material_files (
  drop_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  uploaded INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (drop_id, idx)
);
CREATE TABLE IF NOT EXISTS material_chunks (
  drop_id TEXT NOT NULL,
  file_idx INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (drop_id, file_idx, idx)
);
