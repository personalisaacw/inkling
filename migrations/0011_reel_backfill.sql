-- One-time watch-time figures for Reels that finished tracking before Inkling collected them.
-- Stored on media, never as a media_snapshot row.
ALTER TABLE media ADD COLUMN backfill_skip_rate REAL;
ALTER TABLE media ADD COLUMN backfill_avg_watch_ms REAL;
ALTER TABLE media ADD COLUMN backfill_at INTEGER;
ALTER TABLE media ADD COLUMN backfill_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN backfill_tried_at INTEGER;
