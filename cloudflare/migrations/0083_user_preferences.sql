-- What a user has answered or chosen is one table: `user_preferences`.
--
-- `user_hints` (migration 0066) held a yes or a no for each hint a user
-- had answered. A choice with more than two answers had nowhere to go:
-- what the last column of a nook's papers says, and so lists them by
-- (frontend/src/nookColumn.js). The table is renamed for what it now
-- holds, each row a name and its value as JSON: true or false for a hint
-- dismissed or brought back, a word for a choice
-- (routes/userPreferences.ts says what each name may hold).
--
-- The table is not synchronized, so the schema version stays; and it goes
-- with its user.
CREATE TABLE user_preferences (
	user_uuid VARCHAR(36) NOT NULL,
	name VARCHAR(64) NOT NULL,
	value TEXT NOT NULL,
	at DATETIME NOT NULL,
	PRIMARY KEY (user_uuid, name),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid) ON DELETE CASCADE
);

INSERT INTO user_preferences (user_uuid, name, value, at)
SELECT user_uuid, hint, CASE dismissed WHEN 1 THEN 'true' ELSE 'false' END, at FROM user_hints;

DROP TABLE user_hints;
