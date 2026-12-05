-- Scheduled gifts: a gift reaches the player at available_at (NULL = right away).
ALTER TABLE grants ADD COLUMN available_at TEXT;
-- When the player's devices were alerted about this gift (NULL = not yet).
ALTER TABLE grants ADD COLUMN notified_at TEXT;

-- Phone/browser alert subscriptions (Web Push). Only the push service address and
-- its keys are stored; alerts carry no content, the device shows a fixed message.
CREATE TABLE push_subs (
  endpoint TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_ok_at TEXT
);
CREATE INDEX push_subs_player ON push_subs(player_id);
CREATE INDEX grants_due ON grants(applied_at, notified_at, available_at);
