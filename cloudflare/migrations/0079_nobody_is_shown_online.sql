-- A project no longer says which of its members are online: the green dot
-- on a member's face is gone, and with it the heartbeat a visible window
-- sent each minute and the one table that kept it. Nothing else wrote the
-- table; the admin's "last active" read it beside two other marks (a
-- signed-in request and the end of a stretch of reading), which remain.
--
-- The table is not synchronized, so the schema version stays.

DROP TABLE user_presence;
