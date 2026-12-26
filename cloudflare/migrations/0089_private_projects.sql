-- Whether a project is private: chosen as it is started, and its
-- keeper's to change afterwards. Public to begin with, so every project
-- is as it was. A private project is told to nobody outside it: it is
-- not among Every project, not in a friend's news in the Lounge, not on
-- a member's nook, and not suggested. Someone its keeper invited is
-- shown it, to answer; its invitation link still lets its holder in.
--
-- `projects` is not synchronized, so the schema version stays.
ALTER TABLE projects ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0;
