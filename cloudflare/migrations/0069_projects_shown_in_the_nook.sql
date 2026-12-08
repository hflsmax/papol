-- A member chooses, project by project, whether that project's papers
-- and boards are listed in their own nook beside what they keep, each in
-- their colour for the project (migration 0068). Off to begin with: a
-- nook lists only what its user keeps until they say otherwise.
ALTER TABLE project_members ADD COLUMN shows_in_nook BOOLEAN DEFAULT '0' NOT NULL;
