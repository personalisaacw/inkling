-- All times are epoch ms; capture_minute = floor(captured_at / 60000).
CREATE TABLE account (
  id INTEGER PRIMARY KEY,
  ig_user_id TEXT UNIQUE,
  username TEXT,
  token_enc TEXT,
  token_expires_at INTEGER,
  token_checked_at INTEGER,
  last_tick_at INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL,
  media_type TEXT,
  media_product_type TEXT,
  caption TEXT,
  permalink TEXT,
  thumbnail_url TEXT,
  posted_at INTEGER NOT NULL,
  detected_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'tracking' -- 'tracking' | 'complete'
);

CREATE TABLE media_snapshot (
  media_id TEXT NOT NULL,
  captured_at INTEGER NOT NULL,
  capture_minute INTEGER NOT NULL,
  minutes_since_post REAL NOT NULL,
  views INTEGER,
  reach INTEGER,
  likes INTEGER,
  comments INTEGER,
  shares INTEGER,
  saved INTEGER,
  total_interactions INTEGER,
  follows INTEGER,
  profile_visits INTEGER,
  raw TEXT NOT NULL,
  PRIMARY KEY (media_id, capture_minute)
);

CREATE TABLE account_snapshot (
  account_id INTEGER NOT NULL,
  captured_at INTEGER NOT NULL,
  capture_minute INTEGER NOT NULL,
  window_since INTEGER NOT NULL,
  window_until INTEGER NOT NULL,
  metric TEXT NOT NULL,
  breakdown_value TEXT NOT NULL,
  value INTEGER,
  raw TEXT NOT NULL,
  PRIMARY KEY (account_id, capture_minute, metric, breakdown_value)
);

CREATE TABLE account_profile_snapshot (
  account_id INTEGER NOT NULL,
  captured_at INTEGER NOT NULL,
  capture_minute INTEGER NOT NULL,
  followers_count INTEGER,
  follows_count INTEGER,
  media_count INTEGER,
  PRIMARY KEY (account_id, capture_minute)
);

CREATE TABLE capture_gap (
  media_id TEXT,
  expected_at INTEGER NOT NULL,
  reason TEXT NOT NULL
);

CREATE TABLE demo_media (
  id TEXT PRIMARY KEY,
  posted_at INTEGER NOT NULL,
  seed INTEGER NOT NULL,
  media_product_type TEXT NOT NULL,
  caption TEXT
);
