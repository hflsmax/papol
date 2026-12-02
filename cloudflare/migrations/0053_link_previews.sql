-- A link's preview: what the page a link leads to says of itself (its
-- title, a line or two, who wrote it, the site, a picture), read once and
-- kept by the link as it was written, for every thread that carries the
-- same link. A row with no title is a link read and found to say nothing,
-- kept so it is not asked again at every reading. The picture is in the
-- bucket where board files are, named by its digest.
CREATE TABLE link_previews (
	url TEXT NOT NULL,
	site VARCHAR(255),
	title TEXT,
	description TEXT,
	author VARCHAR(255),
	picture_sha256 VARCHAR(64),
	fetched_at DATETIME NOT NULL,
	PRIMARY KEY (url)
);
CREATE INDEX ix_link_previews_picture_sha256 ON link_previews (picture_sha256) WHERE picture_sha256 IS NOT NULL;
