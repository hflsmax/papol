-- A reply writes no line in an inbox.
--
-- What is said in a thread or a dig one is in is told by the Lounge,
-- which marks it, and by email; the inbox does not say it too. No reply
-- writes a line any more, and the lines replies once wrote (`thread_reply`
-- for a reply in a thread, `dig_post` for a post in a dig) go.
--
-- An email held for the day's or the week's that names such a line
-- (email_held.notification_uuid, migration 0050) would be left out as
-- seen once its line is gone: it lets go of the line first, and is then
-- left out only once its user opened the Lounge (src/jobs/digests.ts).
--
-- Not synchronized, so the schema version stays.
UPDATE email_held SET notification_uuid = NULL
WHERE notification_uuid IN (SELECT uuid FROM notifications WHERE kind IN ('thread_reply', 'dig_post'));

DELETE FROM notifications WHERE kind IN ('thread_reply', 'dig_post');
