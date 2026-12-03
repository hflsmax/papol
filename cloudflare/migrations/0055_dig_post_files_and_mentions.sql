-- A post in a dig is written as a reply in a thread is: it carries
-- pictures and files, each a row here that names the post, uploaded as a
-- board file is and named by its digest. The dig is named too, so what was
-- attached goes with the dig when its owner removes it.
CREATE TABLE dig_post_files (
	uuid VARCHAR(36) NOT NULL,
	dig_uuid VARCHAR(36) NOT NULL,
	post_uuid VARCHAR(36) NOT NULL,
	sha256 VARCHAR(64) NOT NULL,
	name VARCHAR(255) NOT NULL,
	mime VARCHAR(255),
	size INTEGER NOT NULL,
	position INTEGER NOT NULL,
	PRIMARY KEY (uuid),
	FOREIGN KEY(dig_uuid) REFERENCES digs (uuid)
);
CREATE INDEX ix_dig_post_files_dig_uuid ON dig_post_files (dig_uuid, position);
CREATE INDEX ix_dig_post_files_post_uuid ON dig_post_files (post_uuid);
CREATE INDEX ix_dig_post_files_sha256 ON dig_post_files (sha256);

-- Mentions in a dig's posts: someone named in the words, "@Ana Reyes", as
-- thread_mentions keeps them for a thread. The words keep the name as it
-- was written, so the row keeps it too. Each person is named once in each
-- post, and told once.
CREATE TABLE dig_mentions (
	uuid VARCHAR(36) NOT NULL,
	dig_uuid VARCHAR(36) NOT NULL,
	post_uuid VARCHAR(36) NOT NULL,
	user_uuid VARCHAR(36) NOT NULL,
	name VARCHAR(255) NOT NULL,
	created_at DATETIME NOT NULL,
	PRIMARY KEY (uuid),
	FOREIGN KEY(dig_uuid) REFERENCES digs (uuid),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid)
);
CREATE UNIQUE INDEX ux_dig_mentions ON dig_mentions (post_uuid, user_uuid);
CREATE INDEX ix_dig_mentions_dig_uuid ON dig_mentions (dig_uuid);
CREATE INDEX ix_dig_mentions_user_uuid ON dig_mentions (user_uuid);
