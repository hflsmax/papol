-- Each project has a lounge of its own: what its members did in it, and
-- threads they start there and reply in. A thread started in a project's
-- lounge names the project, and is then seen by that project's members
-- and by nobody else, whoever its starter's friends are; one that names
-- none is the Lounge's, seen by its starter and their friends as before.
-- A member's read state for a project (project_member_reads) takes a
-- thread as it takes a paper, a board and a dig: item_kind 'thread'.
ALTER TABLE threads ADD COLUMN project_uuid VARCHAR(36) REFERENCES projects (uuid);
CREATE INDEX ix_threads_project_uuid ON threads (project_uuid, created_at);

-- SQLite cannot loosen a check in place, so the read state is built again
-- with 'thread' among its kinds. Nothing points at this table.
CREATE TABLE project_member_reads_loosened (
	member_uuid VARCHAR(36) NOT NULL,
	item_kind VARCHAR(12) NOT NULL CHECK (item_kind IN ('paper', 'board', 'dig', 'thread')),
	item_uuid VARCHAR(64) NOT NULL,
	seen_at DATETIME NOT NULL,
	PRIMARY KEY (member_uuid, item_kind, item_uuid),
	FOREIGN KEY(member_uuid) REFERENCES project_members (uuid) ON DELETE CASCADE
);
INSERT INTO project_member_reads_loosened (member_uuid, item_kind, item_uuid, seen_at)
	SELECT member_uuid, item_kind, item_uuid, seen_at FROM project_member_reads;
DROP TABLE project_member_reads;
ALTER TABLE project_member_reads_loosened RENAME TO project_member_reads;
CREATE INDEX ix_project_member_reads_member_uuid ON project_member_reads (member_uuid);
