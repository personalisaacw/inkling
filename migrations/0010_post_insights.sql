-- Post insights: new per-post metrics, the Reel length lookup, and (as account_snapshot rows) profile visits.
ALTER TABLE media_snapshot ADD COLUMN skip_rate REAL;
ALTER TABLE media_snapshot ADD COLUMN avg_watch_ms INTEGER;
ALTER TABLE media_snapshot ADD COLUMN total_watch_ms INTEGER;
ALTER TABLE media_snapshot ADD COLUMN reposts INTEGER;
ALTER TABLE media ADD COLUMN length_ms INTEGER;
ALTER TABLE media ADD COLUMN length_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN length_tried_at INTEGER;
