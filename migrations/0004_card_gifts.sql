-- Admin can gift a single card. SQLite can't change a CHECK constraint, so the
-- grants table is rebuilt with 'card' allowed and a card_id column.
CREATE TABLE grants_new (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('rp', 'pack', 'card')),
  amount INTEGER NOT NULL,
  pack_def_id TEXT,
  card_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  applied_at TEXT
);
INSERT INTO grants_new (id, player_id, kind, amount, pack_def_id, note, created_at, applied_at)
  SELECT id, player_id, kind, amount, pack_def_id, note, created_at, applied_at FROM grants;
DROP TABLE grants;
ALTER TABLE grants_new RENAME TO grants;
CREATE INDEX grants_player ON grants(player_id);
