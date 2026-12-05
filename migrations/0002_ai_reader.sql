-- Owner settings (e.g. the monthly AI spending cap) and a record of every AI page read.
-- Only counts and costs are stored here: never the image or the text that was read.
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_usage (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  month TEXT NOT NULL,          -- YYYY-MM (UTC)
  day TEXT NOT NULL,            -- YYYY-MM-DD (UTC)
  created_at TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cost_micros INTEGER NOT NULL  -- US dollars × 1,000,000
);
CREATE INDEX IF NOT EXISTS ai_usage_month ON ai_usage(month);
CREATE INDEX IF NOT EXISTS ai_usage_player_day ON ai_usage(player_id, day);
