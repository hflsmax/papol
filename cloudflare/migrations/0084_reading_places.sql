-- Where a user left each paper is a table of its own again: `reading_places`.
--
-- `user_states` (migration 0038) was made to hold any small thing a user's
-- devices share, a kind, a key and a value as JSON. The hints went to rows
-- of their own (0066, now `user_preferences`, 0083), and only one kind was
-- ever left: 'place', where the middle of the viewer was on a paper. The
-- table is named for that, with a column for each part of a place: the
-- page, the point on it as fractions of the page, and the zoom. `at` is
-- when the reader moved there, by which the change made last wins
-- (routes/readingPlaces.ts).
--
-- The table is not synchronized, so the schema version stays; and it goes
-- with its user.
CREATE TABLE reading_places (
	user_uuid VARCHAR(36) NOT NULL,
	paper_sha256 VARCHAR(64) NOT NULL,
	page INTEGER NOT NULL,
	x FLOAT NOT NULL,
	y FLOAT NOT NULL,
	scale FLOAT NOT NULL,
	at DATETIME NOT NULL,
	PRIMARY KEY (user_uuid, paper_sha256),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid)
) WITHOUT ROWID;

INSERT INTO reading_places (user_uuid, paper_sha256, page, x, y, scale, at)
SELECT user_uuid, "key", json_extract(value, '$.page'), json_extract(value, '$.x'), json_extract(value, '$.y'), json_extract(value, '$.scale'), at
FROM user_states
WHERE kind = 'place' AND json_valid(value) AND json_extract(value, '$.page') IS NOT NULL AND json_extract(value, '$.x') IS NOT NULL
	AND json_extract(value, '$.y') IS NOT NULL AND json_extract(value, '$.scale') IS NOT NULL;

DROP TABLE user_states;
