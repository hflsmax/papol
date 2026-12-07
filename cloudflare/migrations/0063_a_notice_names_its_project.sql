-- A line in the inbox about a project names the project.
--
-- An ask to join, an invitation, and the lines that say someone was let
-- in or joined were tied to their project only by where they lead: the
-- inbox read the project's uuid out of `link` to say whether an ask or an
-- invitation still waited, and a line was taken out by matching its link.
-- `project_uuid` says it outright; `link` is only where the line leads.
ALTER TABLE notifications ADD COLUMN project_uuid VARCHAR(36) REFERENCES projects (uuid);
CREATE INDEX ix_notifications_project_uuid ON notifications (project_uuid) WHERE project_uuid IS NOT NULL;

UPDATE notifications SET project_uuid = (SELECT p.uuid FROM projects p WHERE p.uuid = substr(notifications.link, 10))
WHERE kind IN ('project_ask', 'project_invitation', 'project_accepted', 'project_joined') AND link LIKE '/project/%';
