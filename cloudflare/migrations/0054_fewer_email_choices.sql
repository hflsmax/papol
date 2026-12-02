-- Fewer choices of email. A friend's dig on a paper in the reader's nook
-- has no email of its own any more: the email of the Lounge says it, and
-- what was chosen for it is let go. A post in a dig the reader is in and
-- a mention in a thread are one choice with a reply in a thread they are
-- in, `thread_activity`: it takes what was chosen for the posts, else
-- for the mentions. Emails held under the old kinds follow. The email of
-- people to ask is no longer sent, and what was chosen for it goes too;
-- the Lounge still suggests people.
UPDATE users SET email_frequency = json_remove(
	CASE WHEN coalesce(json_extract(email_frequency, '$.dig_reply'), json_extract(email_frequency, '$.mention')) IS NULL THEN email_frequency
		ELSE json_set(email_frequency, '$.thread_activity', coalesce(json_extract(email_frequency, '$.dig_reply'), json_extract(email_frequency, '$.mention'))) END,
	'$.friend_dig', '$.dig_reply', '$.mention', '$.friend_suggestions')
WHERE json_valid(email_frequency) AND (email_frequency LIKE '%friend_dig%' OR email_frequency LIKE '%dig_reply%' OR email_frequency LIKE '%mention%' OR email_frequency LIKE '%friend_suggestions%');
UPDATE email_held SET kind = 'thread_activity' WHERE kind IN ('dig_reply', 'mention');
DELETE FROM email_held WHERE kind = 'friend_dig';
