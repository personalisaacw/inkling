-- Where a Reel's stored length came from: 'file' (read from the video) or 'manual' (entered by the owner).
-- NULL for rows that existed before this column.
ALTER TABLE media ADD COLUMN length_source TEXT;
