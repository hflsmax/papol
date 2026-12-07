-- A keeper invites; nobody is put into a project.
--
-- An invitation is a keeper asking a user to join: one row to a project
-- and a user, told to them in their inbox and by email, and answered by
-- them alone. Accept makes them a member and the row is spent. Not now
-- (`declined_at`) is quiet, as with a friend request: the keeper is never
-- told, the invitation still reads Invited to them, and inviting again
-- says nothing new. `withdrawn_at` is a declined invitation its keeper
-- took back, kept so that inviting again is not a second invitation; one
-- still waiting that is taken back is removed.
--
-- The invitation link stands as it was: whoever follows it joins.
CREATE TABLE project_invitations (
	uuid VARCHAR(36) NOT NULL,
	project_uuid VARCHAR(36) NOT NULL,
	user_uuid VARCHAR(36) NOT NULL,
	invited_by VARCHAR(36) NOT NULL,
	created_at DATETIME NOT NULL,
	declined_at DATETIME,
	withdrawn_at DATETIME,
	PRIMARY KEY (uuid),
	CONSTRAINT uq_project_invitation UNIQUE (project_uuid, user_uuid),
	FOREIGN KEY(project_uuid) REFERENCES projects (uuid),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid),
	FOREIGN KEY(invited_by) REFERENCES users (uuid)
);
CREATE INDEX ix_project_invitations_project_uuid ON project_invitations (project_uuid);
CREATE INDEX ix_project_invitations_user_uuid ON project_invitations (user_uuid);
CREATE INDEX ix_project_invitations_invited_by ON project_invitations (invited_by);
