-- At Pacific-day rollover two snapshots (closing window, new window) share one capture minute,
-- so window_since joins the primary key. No secondary indexes exist on this table.
CREATE TABLE account_snapshot_new (
  account_id INTEGER NOT NULL,
  captured_at INTEGER NOT NULL,
  capture_minute INTEGER NOT NULL,
  window_since INTEGER NOT NULL,
  window_until INTEGER NOT NULL,
  metric TEXT NOT NULL,
  breakdown_value TEXT NOT NULL,
  value INTEGER,
  raw TEXT NOT NULL,
  PRIMARY KEY (account_id, capture_minute, window_since, metric, breakdown_value)
);
INSERT INTO account_snapshot_new (account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw)
  SELECT account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw FROM account_snapshot;
DROP TABLE account_snapshot;
ALTER TABLE account_snapshot_new RENAME TO account_snapshot;
