-- Admin "reset progress": bumping this tells every device of the player to clear its
-- local game before syncing, so an old copy can't be uploaded over the fresh start.
ALTER TABLE players ADD COLUMN reset_epoch INTEGER NOT NULL DEFAULT 0;
