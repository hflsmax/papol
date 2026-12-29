-- A link to a post on X is shown as the post whole: all its words, when
-- it was written, the post it quotes, and what it carries. `posted_at`
-- marks a preview as a post read whole. What a post carries is kept one
-- row each, in the order the post shows them: a photo, or a video or GIF
-- with its still. The bytes are in the bucket where board files are,
-- named by their digests; a video too long to keep has its still alone.
--
-- The posts on X read before this are forgotten, so each is read again,
-- whole, the next time a thread that carries it is opened.
--
-- Neither table is synchronized, so the schema version stays.
ALTER TABLE link_previews ADD COLUMN posted_at DATETIME;
ALTER TABLE link_previews ADD COLUMN quoted_author VARCHAR(255);
ALTER TABLE link_previews ADD COLUMN quoted_words TEXT;
CREATE TABLE link_preview_media (
	url TEXT NOT NULL,
	position INTEGER NOT NULL,
	kind VARCHAR(8) NOT NULL,
	picture_sha256 VARCHAR(64) NOT NULL,
	video_sha256 VARCHAR(64),
	width INTEGER,
	height INTEGER,
	alt TEXT,
	PRIMARY KEY (url, position)
);
CREATE INDEX ix_link_preview_media_picture_sha256 ON link_preview_media (picture_sha256);
CREATE INDEX ix_link_preview_media_video_sha256 ON link_preview_media (video_sha256) WHERE video_sha256 IS NOT NULL;
DELETE FROM link_previews WHERE site = 'X';
