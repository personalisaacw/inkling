ALTER TABLE account ADD COLUMN time_zone TEXT; -- IANA name, e.g. 'America/Toronto'; NULL until the first goal save
CREATE TABLE weekly_goal (
  account_id     INTEGER NOT NULL,
  effective_week TEXT    NOT NULL, -- local Monday, 'YYYY-MM-DD'
  target         INTEGER NOT NULL CHECK (target BETWEEN 1 AND 21),
  set_at         INTEGER NOT NULL, -- epoch ms
  PRIMARY KEY (account_id, effective_week)
);
