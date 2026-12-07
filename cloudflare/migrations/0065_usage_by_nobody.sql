-- Use that is nobody's names nobody.
--
-- `api_usage.user_uuid` was '' for a reader not signed in and for Papol
-- itself, because the column was part of the primary key and so could
-- not be null, and for the same reason it was no foreign key. It is null
-- for nobody now, and otherwise names a user: a closed account keeps its
-- row in `users`, so its use stays counted under it. One row a day, a
-- user and what was asked is held by two indexes, one for a user's rows
-- and one for nobody's.
CREATE TABLE api_usage_named (
	day VARCHAR(10) NOT NULL,
	user_uuid VARCHAR(36),
	service VARCHAR(40) NOT NULL,
	operation VARCHAR(40) NOT NULL,
	calls INTEGER NOT NULL DEFAULT 0,
	failures INTEGER NOT NULL DEFAULT 0,
	throttled INTEGER NOT NULL DEFAULT 0,
	units INTEGER NOT NULL DEFAULT 0,
	input_tokens INTEGER NOT NULL DEFAULT 0,
	output_tokens INTEGER NOT NULL DEFAULT 0,
	cost_micros INTEGER NOT NULL DEFAULT 0,
	FOREIGN KEY(user_uuid) REFERENCES users (uuid)
);

-- A row under a uuid no user has is nobody's too.
INSERT INTO api_usage_named (day, user_uuid, service, operation, calls, failures, throttled, units, input_tokens, output_tokens, cost_micros)
SELECT a.day, u.uuid, a.service, a.operation, sum(a.calls), sum(a.failures), sum(a.throttled), sum(a.units), sum(a.input_tokens), sum(a.output_tokens), sum(a.cost_micros)
FROM api_usage a LEFT JOIN users u ON u.uuid = a.user_uuid
GROUP BY a.day, u.uuid, a.service, a.operation;

DROP TABLE api_usage;
ALTER TABLE api_usage_named RENAME TO api_usage;
CREATE UNIQUE INDEX ux_api_usage_user ON api_usage (user_uuid, day, service, operation) WHERE user_uuid IS NOT NULL;
CREATE UNIQUE INDEX ux_api_usage_nobody ON api_usage (day, service, operation) WHERE user_uuid IS NULL;
CREATE INDEX ix_api_usage_day ON api_usage (day);
