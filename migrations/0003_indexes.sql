-- Keep D1 rows-read low: recordGap dedupe and per-post gap lookups, and newest-first post listing.
CREATE INDEX IF NOT EXISTS capture_gap_media ON capture_gap(media_id, expected_at);
CREATE INDEX IF NOT EXISTS media_posted ON media(posted_at);
