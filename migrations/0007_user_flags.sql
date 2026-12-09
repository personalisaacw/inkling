-- Per-account one-time flags (e.g. dismissed hints), keyed by the verified Access subject.
CREATE TABLE user_flags (
  subject TEXT NOT NULL,
  flag    TEXT NOT NULL,
  set_at  INTEGER NOT NULL,
  PRIMARY KEY (subject, flag)
);
