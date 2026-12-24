-- Projects Papol suggests a user join, in the Lounge.
--
-- Which projects are suggested is said on the project: `suggested`. For
-- now it is one, the Writers Workshop, marked here by its name.
--
-- A suggestion is not kept, as one of a person is not (migration 0040):
-- it is read off the projects marked each time it is asked for. What is
-- kept is only the no: `hidden_at` once the user pressed Not interested,
-- so the project is not suggested to them again.
--
-- `projects` is not synchronized, so the schema version stays.
ALTER TABLE projects ADD COLUMN suggested BOOLEAN DEFAULT '0' NOT NULL;
UPDATE projects SET suggested = 1 WHERE deleted_at IS NULL AND lower(name) IN ('writers workshop', 'writer''s workshop', 'writers'' workshop');

CREATE TABLE project_suggestions (
	user_uuid VARCHAR(36) NOT NULL,
	project_uuid VARCHAR(36) NOT NULL,
	hidden_at DATETIME NOT NULL,
	PRIMARY KEY (user_uuid, project_uuid),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid),
	FOREIGN KEY(project_uuid) REFERENCES projects (uuid)
);
CREATE INDEX ix_project_suggestions_project_uuid ON project_suggestions (project_uuid);
