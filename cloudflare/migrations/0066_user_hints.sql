-- What Papol has told a user once, or been told by them, is a row of its own.
--
-- A hint a user had seen or dismissed (the Learn Papol cards, the return
-- pill hidden, "Don't show again" on a notice, the answers about the Mac
-- app) was a row of user_states with kind 'flag': keyed by the name of the
-- browser storage it was copied from, its value the JSON of whatever word
-- that browser kept there ('seen', 'hidden', '1'), or null once taken back.
-- The browser's storage was what decided; the row was a copy passed
-- between devices.
--
-- `user_hints` is what decides for a signed-in user (routes/userHints.ts):
-- one row for each hint they have answered, dismissed or brought back, and
-- when. No row, the hint has not been shown. A device still keeps a copy,
-- to work offline and to answer before Papol has; it is the account's
-- copy, taken whole when the account is first seen there.
CREATE TABLE user_hints (
	user_uuid VARCHAR(36) NOT NULL,
	hint VARCHAR(64) NOT NULL,
	dismissed INTEGER NOT NULL CHECK (dismissed IN (0, 1)),
	at DATETIME NOT NULL,
	PRIMARY KEY (user_uuid, hint),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid) ON DELETE CASCADE
);
CREATE INDEX ix_user_hints_user_uuid ON user_hints (user_uuid, hint);

INSERT INTO user_hints (user_uuid, hint, dismissed, at)
SELECT user_uuid, "key", CASE WHEN value IS NULL OR value = 'null' THEN 0 ELSE 1 END, at
FROM user_states WHERE kind = 'flag' AND length("key") <= 64;

DELETE FROM user_states WHERE kind = 'flag';
