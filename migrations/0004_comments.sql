CREATE TABLE media_comment (
  media_id TEXT NOT NULL, comment_id TEXT NOT NULL, username TEXT, text TEXT NOT NULL,
  like_count INTEGER NOT NULL DEFAULT 0, commented_at INTEGER NOT NULL,
  PRIMARY KEY (media_id, comment_id)
);
CREATE INDEX media_comment_top ON media_comment(media_id, like_count DESC, commented_at DESC);
ALTER TABLE media ADD COLUMN comments_fetched_at INTEGER;
ALTER TABLE media ADD COLUMN comments_error TEXT;
