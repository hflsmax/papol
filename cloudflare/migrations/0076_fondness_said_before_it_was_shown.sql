-- Fondness is shown now: to whoever is shown the copy it is said on (a
-- visitor to the nook, a friend in the Lounge, a member of a project that
-- holds the paper). Every fondness said until today was said under a
-- heart that read "Only you see this", so each is marked kept back, and
-- stays so until its user says it again (papers/visibility.ts).
--
-- `ratings_public` is the mark: the column left from when copies had
-- three ratings, on for every copy and read by nothing until now.
--
-- Each copy changed is written to its user's change log, so that a
-- replica learns its fondness is kept back and draws the padlock on it.
CREATE TABLE _marking_at (at TEXT NOT NULL);
INSERT INTO _marking_at VALUES (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

UPDATE copies SET ratings_public = 0, revision = revision + 1, updated_at = (SELECT at FROM _marking_at)
WHERE rating_liking IS NOT NULL AND ratings_public != 0;

INSERT INTO _server_change_log (user_uuid, table_name, row_uuid, revision, operation, row_json, created_at)
SELECT c.user_uuid, 'copies', c.uuid, c.revision, 'upsert', json_object(
	'uuid', c.uuid, 'paper_sha256', c.paper_sha256, 'user_uuid', c.user_uuid,
	'shelf_uuid', c.shelf_uuid, 'summary', c.summary, 'thought', c.thought,
	'is_author', json(CASE WHEN c.is_author THEN 'true' ELSE 'false' END), 'rating_expertise', c.rating_expertise, 'rating_reading', c.rating_reading,
	'rating_liking', c.rating_liking, 'created_at', c.created_at, 'updated_at', c.updated_at,
	'revision', c.revision, 'deleted_at', c.deleted_at, 'thought_public', json(CASE WHEN c.thought_public THEN 'true' ELSE 'false' END),
	'ratings_public', json(CASE WHEN c.ratings_public THEN 'true' ELSE 'false' END), 'summary_public', json(CASE WHEN c.summary_public THEN 'true' ELSE 'false' END), 'tags_public', json(CASE WHEN c.tags_public THEN 'true' ELSE 'false' END),
	'pinned', json(CASE WHEN c.pinned THEN 'true' ELSE 'false' END), 'kept', json(CASE WHEN c.kept THEN 'true' ELSE 'false' END)), a.at
FROM copies c JOIN _marking_at a ON c.updated_at = a.at
WHERE c.rating_liking IS NOT NULL AND c.ratings_public = 0;

DROP TABLE _marking_at;
