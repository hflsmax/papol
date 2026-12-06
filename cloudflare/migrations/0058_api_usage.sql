-- What Papol has asked of the services outside it that cost money or
-- count what they are asked (src/usage.ts): Claude, Google's OCR, the
-- email API, the bibliographic indexes, the rendering browser and the
-- pages a link leads to. One row a day, a user, a service and what was
-- asked of it, added to as it is asked again.
--
-- `user_uuid` is who caused the asking: the signed-in reader of the
-- request, the reader a job was queued for, or, for an email, whoever it
-- was sent to. '' is nobody: a reader not signed in, or Papol itself
-- (the day's emails, an admin's announcement). It is not a foreign key,
-- so that nobody can be a row, and a closed account's use stays counted.
--
-- `calls` are requests made, of which `failures` were refused or went
-- unanswered and `throttled` were turned away for asking too often.
-- `units` are what the service counts: pages read, emails sent,
-- milliseconds of browser. `cost_micros` is millionths of a US dollar at
-- the list price, where the service has one.
CREATE TABLE api_usage (
	day VARCHAR(10) NOT NULL,
	user_uuid VARCHAR(36) NOT NULL DEFAULT '',
	service VARCHAR(40) NOT NULL,
	operation VARCHAR(40) NOT NULL,
	calls INTEGER NOT NULL DEFAULT 0,
	failures INTEGER NOT NULL DEFAULT 0,
	throttled INTEGER NOT NULL DEFAULT 0,
	units INTEGER NOT NULL DEFAULT 0,
	input_tokens INTEGER NOT NULL DEFAULT 0,
	output_tokens INTEGER NOT NULL DEFAULT 0,
	cost_micros INTEGER NOT NULL DEFAULT 0,
	PRIMARY KEY (day, user_uuid, service, operation)
);
CREATE INDEX ix_api_usage_user ON api_usage (user_uuid, day);
