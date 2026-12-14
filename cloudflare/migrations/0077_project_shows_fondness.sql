-- Whether a project shows how fond its members are of its papers: its
-- keeper's choice, off until they turn it on.
ALTER TABLE projects ADD COLUMN shows_fondness INTEGER NOT NULL DEFAULT 0;
