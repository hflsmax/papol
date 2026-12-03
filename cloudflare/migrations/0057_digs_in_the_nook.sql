-- A dig of its writer's own (on a paper, or on a mark of theirs on one)
-- joins what the desktop keeps: it is written into the nook's replica
-- first and sent at the next sync, as a summary is, so a paper added a
-- moment ago can be dug before the service has heard of it.
--
-- A synchronized row is versioned, and a replica tells a removal by a
-- tombstone. The service still removes a dig outright, with everything
-- posted in it; `deleted_at` is set only on the row as the change log
-- sends it, so no query here has a removed dig to leave out.
ALTER TABLE digs ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE digs ADD COLUMN deleted_at DATETIME;

UPDATE settings SET value = '8' WHERE "key" = 'schema_version';
