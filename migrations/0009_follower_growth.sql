ALTER TABLE account ADD COLUMN follower_rebuild TEXT; -- JSON state of the follower-history rebuild; NULL until first run
CREATE TABLE follower_hour (
  account_id INTEGER NOT NULL,
  hour       INTEGER NOT NULL, -- epoch ms at the start of the UTC hour
  followers  INTEGER NOT NULL,
  source     TEXT    NOT NULL CHECK (source IN ('recorded','rebuilt')),
  PRIMARY KEY (account_id, hour)
);
-- Backfill: one recorded row per UTC hour, holding the hour's last non-null followers_count.
INSERT INTO follower_hour SELECT account_id, (capture_minute/60)*3600000, followers_count, 'recorded' FROM account_profile_snapshot s WHERE followers_count IS NOT NULL AND capture_minute = (SELECT MAX(capture_minute) FROM account_profile_snapshot t WHERE t.account_id=s.account_id AND t.capture_minute BETWEEN (s.capture_minute/60)*60 AND (s.capture_minute/60)*60+59 AND t.followers_count IS NOT NULL);
