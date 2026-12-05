-- Messages from players to the person who runs PokerMans: feedback ("ideas to make
-- it better") and reported questions Claude couldn't fix. Shown on the admin page.
CREATE TABLE IF NOT EXISTS inbox (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  kind TEXT NOT NULL,           -- 'feedback' | 'report'
  message TEXT NOT NULL,        -- what the player typed, or the report reason
  context TEXT,                 -- JSON: for a report, the question, its answer, unit and why Claude couldn't fix it
  created_at TEXT NOT NULL,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS inbox_created ON inbox(created_at);
CREATE INDEX IF NOT EXISTS inbox_player_created ON inbox(player_id, created_at);
