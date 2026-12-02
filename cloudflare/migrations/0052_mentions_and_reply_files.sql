-- A reply carries pictures and files as a thread's starter's words do:
-- a row of thread_files that names the reply as well as the thread. One
-- that names no reply is the starter's own. The thread is still named, so
-- what was attached goes with the thread whoever attached it.
ALTER TABLE thread_files ADD COLUMN reply_uuid VARCHAR(36);
CREATE INDEX ix_thread_files_reply_uuid ON thread_files (reply_uuid) WHERE reply_uuid IS NOT NULL;

-- Mentions: a friend named in what was said in a thread, "@Ana Reyes" in
-- the words. In the starter's own words (no reply named) or in one reply.
-- The words keep the name as it was written, so the row keeps it too:
-- whoever is named may change their name, and the words still lead to
-- them. Each person is named once in each thing said, and told once.
CREATE TABLE thread_mentions (
	uuid VARCHAR(36) NOT NULL,
	thread_uuid VARCHAR(36) NOT NULL,
	reply_uuid VARCHAR(36),
	user_uuid VARCHAR(36) NOT NULL,
	name VARCHAR(255) NOT NULL,
	created_at DATETIME NOT NULL,
	PRIMARY KEY (uuid),
	FOREIGN KEY(thread_uuid) REFERENCES threads (uuid),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid)
);
CREATE UNIQUE INDEX ux_thread_mentions ON thread_mentions (thread_uuid, coalesce(reply_uuid, ''), user_uuid);
CREATE INDEX ix_thread_mentions_user_uuid ON thread_mentions (user_uuid);
