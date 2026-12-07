-- A reaction is a row of its own.
--
-- Since 0051 an emoji set on a thread or a dig was kept as a reply or a
-- post with `emoji` named, and every reader of replies and posts left
-- those rows out (emoji IS NULL). Now replies and posts are only what was
-- said, and the emoji set on them are `thread_reactions` and
-- `dig_reactions`, shaped as the mentions and the files of each are: the
-- thread or the dig that holds it, and the reply or the post it is on,
-- if it is on one.
--
-- A reaction goes with what it is on (ON DELETE CASCADE). A user sets
-- each emoji once on each thing. `notification_uuid` is the line the
-- reaction put in the inbox of whoever wrote the thing, so that an emoji
-- taken back takes its own unread line with it; before, the line was
-- found again by its words.
CREATE TABLE thread_reactions (
	uuid VARCHAR(36) NOT NULL,
	thread_uuid VARCHAR(36) NOT NULL,
	reply_uuid VARCHAR(36),
	user_uuid VARCHAR(36) NOT NULL,
	emoji VARCHAR(32) NOT NULL,
	notification_uuid VARCHAR(36),
	created_at DATETIME NOT NULL,
	PRIMARY KEY (uuid),
	FOREIGN KEY(thread_uuid) REFERENCES threads (uuid) ON DELETE CASCADE,
	FOREIGN KEY(reply_uuid) REFERENCES thread_replies (uuid) ON DELETE CASCADE,
	FOREIGN KEY(user_uuid) REFERENCES users (uuid),
	FOREIGN KEY(notification_uuid) REFERENCES notifications (uuid) ON DELETE SET NULL
);
CREATE UNIQUE INDEX ux_thread_reactions_on_thread ON thread_reactions (thread_uuid, user_uuid, emoji) WHERE reply_uuid IS NULL;
CREATE UNIQUE INDEX ux_thread_reactions_on_reply ON thread_reactions (reply_uuid, user_uuid, emoji) WHERE reply_uuid IS NOT NULL;
CREATE INDEX ix_thread_reactions_thread_uuid ON thread_reactions (thread_uuid, created_at);
CREATE INDEX ix_thread_reactions_user_uuid ON thread_reactions (user_uuid);
CREATE INDEX ix_thread_reactions_notification_uuid ON thread_reactions (notification_uuid) WHERE notification_uuid IS NOT NULL;

CREATE TABLE dig_reactions (
	uuid VARCHAR(36) NOT NULL,
	dig_uuid VARCHAR(36) NOT NULL,
	post_uuid VARCHAR(36),
	user_uuid VARCHAR(36) NOT NULL,
	emoji VARCHAR(32) NOT NULL,
	notification_uuid VARCHAR(36),
	created_at DATETIME NOT NULL,
	PRIMARY KEY (uuid),
	FOREIGN KEY(dig_uuid) REFERENCES digs (uuid) ON DELETE CASCADE,
	FOREIGN KEY(post_uuid) REFERENCES dig_posts (uuid) ON DELETE CASCADE,
	FOREIGN KEY(user_uuid) REFERENCES users (uuid),
	FOREIGN KEY(notification_uuid) REFERENCES notifications (uuid) ON DELETE SET NULL
);
CREATE UNIQUE INDEX ux_dig_reactions_on_dig ON dig_reactions (dig_uuid, user_uuid, emoji) WHERE post_uuid IS NULL;
CREATE UNIQUE INDEX ux_dig_reactions_on_post ON dig_reactions (post_uuid, user_uuid, emoji) WHERE post_uuid IS NOT NULL;
CREATE INDEX ix_dig_reactions_dig_uuid ON dig_reactions (dig_uuid, created_at);
CREATE INDEX ix_dig_reactions_user_uuid ON dig_reactions (user_uuid);
CREATE INDEX ix_dig_reactions_notification_uuid ON dig_reactions (notification_uuid) WHERE notification_uuid IS NOT NULL;

-- Every reaction there is, as it was set. Its unread line in the inbox is
-- found one last time by what it says: written to whoever wrote the
-- thing, from whoever set the emoji, naming the emoji, in the moment the
-- emoji was set.
INSERT INTO thread_reactions (uuid, thread_uuid, reply_uuid, user_uuid, emoji, notification_uuid, created_at)
SELECT r.uuid, r.thread_uuid, r.on_reply_uuid, r.user_uuid, r.emoji, (
	SELECT n.uuid FROM notifications n
	WHERE n.kind = 'reaction' AND n.read = 0 AND n.actor_uuid = r.user_uuid
		AND n.user_uuid = coalesce((SELECT o.user_uuid FROM thread_replies o WHERE o.uuid = r.on_reply_uuid), (SELECT t.user_uuid FROM threads t WHERE t.uuid = r.thread_uuid))
		AND instr(n.content, ' reacted ' || r.emoji || ' to ') > 0
		AND abs(julianday(n.created_at) - julianday(r.created_at)) * 86400 < 5
	ORDER BY n.created_at LIMIT 1), r.created_at
FROM thread_replies r
WHERE r.emoji IS NOT NULL
	AND (r.on_reply_uuid IS NULL OR EXISTS (SELECT 1 FROM thread_replies o WHERE o.uuid = r.on_reply_uuid AND o.emoji IS NULL));

INSERT INTO dig_reactions (uuid, dig_uuid, post_uuid, user_uuid, emoji, notification_uuid, created_at)
SELECT r.uuid, r.dig_uuid, r.on_post_uuid, r.user_uuid, r.emoji, (
	SELECT n.uuid FROM notifications n
	WHERE n.kind = 'reaction' AND n.read = 0 AND n.actor_uuid = r.user_uuid
		AND n.user_uuid = coalesce((SELECT o.user_uuid FROM dig_posts o WHERE o.uuid = r.on_post_uuid), (SELECT d.user_uuid FROM digs d WHERE d.uuid = r.dig_uuid))
		AND instr(n.content, ' reacted ' || r.emoji || ' to ') > 0
		AND abs(julianday(n.created_at) - julianday(r.created_at)) * 86400 < 5
	ORDER BY n.created_at LIMIT 1), r.created_at
FROM dig_posts r
WHERE r.emoji IS NOT NULL
	AND (r.on_post_uuid IS NULL OR EXISTS (SELECT 1 FROM dig_posts o WHERE o.uuid = r.on_post_uuid AND o.emoji IS NULL));

-- A line is one reaction's: where two were set in the same moment and
-- cannot be told apart, neither claims it.
CREATE TABLE _twice AS
SELECT notification_uuid FROM (
	SELECT notification_uuid FROM thread_reactions WHERE notification_uuid IS NOT NULL
	UNION ALL SELECT notification_uuid FROM dig_reactions WHERE notification_uuid IS NOT NULL
) GROUP BY notification_uuid HAVING count(*) > 1;
UPDATE thread_reactions SET notification_uuid = NULL WHERE notification_uuid IN (SELECT notification_uuid FROM _twice);
UPDATE dig_reactions SET notification_uuid = NULL WHERE notification_uuid IN (SELECT notification_uuid FROM _twice);
DROP TABLE _twice;

-- Replies and posts are what was said, and nothing else.
DELETE FROM thread_replies WHERE emoji IS NOT NULL;
DELETE FROM dig_posts WHERE emoji IS NOT NULL;
DROP INDEX ux_thread_replies_reaction;
DROP INDEX ix_thread_replies_on_reply_uuid;
DROP INDEX ux_dig_posts_reaction;
DROP INDEX ix_dig_posts_on_post_uuid;
ALTER TABLE thread_replies DROP COLUMN emoji;
ALTER TABLE thread_replies DROP COLUMN on_reply_uuid;
ALTER TABLE dig_posts DROP COLUMN emoji;
ALTER TABLE dig_posts DROP COLUMN on_post_uuid;
