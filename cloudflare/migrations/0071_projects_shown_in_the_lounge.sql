-- A member chooses, project by project, whether what is done in that
-- project (its lounge: papers, boards, digs and threads) is also listed
-- in their own Lounge beside their friends' news. Off to begin with. It
-- changes only what that member reads: nobody outside the project sees
-- anything of it.
ALTER TABLE project_members ADD COLUMN shows_in_lounge BOOLEAN DEFAULT '0' NOT NULL;
