-- Ready-made question sets: kept for the admin, who sends copies to chosen players.
-- A copy travels as a material_drops row (set_id says which set it came from).
CREATE TABLE IF NOT EXISTS question_sets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  units TEXT NOT NULL,
  question_count INTEGER NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS question_set_chunks (
  set_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (set_id, idx)
);
ALTER TABLE material_drops ADD COLUMN set_id TEXT;
