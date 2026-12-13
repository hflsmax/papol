-- Who may have a paper's reading aids prepared.
--
-- Preparing a paper's aids is a paid asking of Claude (papers/aids.ts),
-- so it is the admin's to hand out, to a person or to a project: a person
-- so chosen may have the aids prepared for the papers in their own nook,
-- and a paper a chosen project holds may have its aids prepared by
-- anyone signed in. Nobody and no project is chosen until the admin says
-- so; an admin prepares them anywhere, as before. Aids that are kept are
-- read by anyone who can open the paper, whoever had them prepared.
--
-- Neither table is synchronized, so the schema version stays.

ALTER TABLE users ADD COLUMN can_prepare_aids BOOLEAN DEFAULT '0' NOT NULL;
ALTER TABLE projects ADD COLUMN can_prepare_aids BOOLEAN DEFAULT '0' NOT NULL;
