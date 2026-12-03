-- A member chooses, project by project, whether that project reads what
-- they wrote on a paper they keep on a private shelf: their digs on it,
-- and their ink. Off to begin with, so nothing anyone kept to themselves
-- with a private shelf is shown by this change. Their friends and the
-- Lounge are kept out by a private shelf whatever is chosen here.
ALTER TABLE project_members ADD COLUMN shows_private_shelf BOOLEAN DEFAULT '0' NOT NULL;
