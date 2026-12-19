-- The time a user has spent on each paper, kept as one row a paper.
--
-- A nook says of every paper how long its user has read it and when they
-- last did, and it is opened far more often than anyone reads: summing a
-- user's spans each time went through every span they ever made (about a
-- thousand rows a load for the fullest nook, a third of a million a day).
-- The sums are kept here instead, written again for a paper whenever one
-- of its spans is (routes/activity.ts), so a nook reads a row a paper.
--
-- `last_at` is when the latest span ended; `last_read_at` when the latest
-- span holding any time did, which is what orders the papers under
-- Passing. Not synchronized, as the spans are not; and it goes with its
-- user, as they do.
CREATE TABLE activity_totals (
	user_uuid VARCHAR(36) NOT NULL,
	subject VARCHAR(64) NOT NULL,
	seconds INTEGER NOT NULL,
	last_at DATETIME NOT NULL,
	last_read_at DATETIME,
	PRIMARY KEY (user_uuid, subject),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid)
) WITHOUT ROWID;

INSERT INTO activity_totals (user_uuid, subject, seconds, last_at, last_read_at)
SELECT user_uuid, subject, sum(seconds), max(ended_at), max(CASE WHEN seconds > 0 THEN ended_at END)
FROM activity GROUP BY user_uuid, subject;
