-- How often a user is sent each kind of email is a row, not a JSON object.
--
-- `users.email_frequency` held a JSON object, kind to frequency, so that
-- a kind could be added without a migration; who to write to was asked
-- with json_extract, and nothing held a frequency to the four there are.
-- `email_preferences` is one row for each kind a user moved from where
-- it starts (src/emails.ts): no row, the kind is at its preset.
CREATE TABLE email_preferences (
	user_uuid VARCHAR(36) NOT NULL,
	kind VARCHAR(40) NOT NULL,
	frequency VARCHAR(8) NOT NULL CHECK (frequency IN ('now', 'daily', 'weekly', 'never')),
	PRIMARY KEY (user_uuid, kind),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid) ON DELETE CASCADE
);
CREATE INDEX ix_email_preferences_user_uuid ON email_preferences (user_uuid, kind);

INSERT INTO email_preferences (user_uuid, kind, frequency)
SELECT u.uuid, j.key, j.value FROM users u, json_each(u.email_frequency) j
WHERE json_valid(u.email_frequency) AND json_type(u.email_frequency) = 'object'
	AND j.key IN ('friend_request', 'project_invitation', 'lounge_activity', 'thread_activity', 'feedback_report')
	AND j.value IN ('now', 'daily', 'weekly', 'never');

ALTER TABLE users DROP COLUMN email_frequency;
