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
-- How often a user is sent each kind of email (`email_preferences`,
-- migration 0064) is a choice like any other and moves here too: a row
-- named `email.<kind>`, its value the frequency (emails.ts, which alone
-- writes them and knows what each kind offers).
--
-- Neither table is synchronized, so the schema version stays; and the
-- one that remains goes with its user.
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

INSERT INTO user_preferences (user_uuid, name, value, at)
SELECT user_uuid, 'email.' || kind, json_quote(frequency), strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM email_preferences;

DROP TABLE email_preferences;
