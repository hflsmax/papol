-- A project has no tags of its own any more. Every member already has
-- tags for their papers, and a second set on the project's page, shared
-- and named apart, was one vocabulary too many.
--
-- What a project's tags said is kept, in each member's own tags: every
-- member who keeps a paper the project tagged finds that tag, by its
-- name, on their copy of it. A tag of theirs with that name (whatever its
-- capitals) is the one used, brought back if they had deleted it; a
-- member with none is given one. A member who does not keep the paper has
-- no copy to carry a tag, and gets none.
--
-- `tags` and `copy_tags` are synchronized, so each row written here is
-- versioned and entered in its member's change log, as writeSynced would
-- have: a Mac that is only pulling changes hears of them. The shape of no
-- synchronized table changes, so the schema version stays.

-- One moment for every row written here, which is also how the rows are
-- found again to be logged.
CREATE TABLE _moving_at AS SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS at;

-- Each tag a member is owed on a copy they keep. Two projects may spell
-- one name with different capitals: one spelling is taken.
CREATE TABLE _moving_tags AS
SELECT m.user_uuid, c.uuid AS copy_uuid, lower(t.name) AS name_key, min(t.name) AS name
FROM project_paper_tags l
JOIN project_tags t ON t.uuid = l.tag_uuid
JOIN project_papers pp ON pp.uuid = l.project_paper_uuid
JOIN project_members m ON m.project_uuid = l.project_uuid
JOIN copies c ON c.user_uuid = m.user_uuid AND c.paper_sha256 = pp.paper_sha256
	AND c.deleted_at IS NULL AND c.kept
GROUP BY m.user_uuid, c.uuid, lower(t.name);

-- A member's own tag of that name, where they have one: a live one before
-- a deleted one.
CREATE TABLE _moving_own AS
SELECT w.user_uuid, w.name_key, (
	SELECT g.uuid FROM tags g WHERE g.user_uuid = w.user_uuid AND lower(g.name) = w.name_key
	ORDER BY g.deleted_at IS NOT NULL, g.uuid LIMIT 1
) AS tag_uuid, min(w.name) AS name
FROM _moving_tags w GROUP BY w.user_uuid, w.name_key;

UPDATE tags SET deleted_at = NULL, revision = revision + 1, updated_at = (SELECT at FROM _moving_at)
WHERE deleted_at IS NOT NULL AND uuid IN (SELECT tag_uuid FROM _moving_own);

INSERT INTO tags (uuid, user_uuid, name, created_at, updated_at, revision, deleted_at)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-'
         || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
       o.user_uuid, o.name, a.at, a.at, 1, NULL
FROM _moving_own o, _moving_at a WHERE o.tag_uuid IS NULL;

UPDATE _moving_own SET tag_uuid = (
	SELECT g.uuid FROM tags g WHERE g.user_uuid = _moving_own.user_uuid AND g.name = _moving_own.name
) WHERE tag_uuid IS NULL;

-- The tag on the copy: a link taken off earlier goes back on, and a copy
-- without one is given it.
UPDATE copy_tags SET deleted_at = NULL, revision = revision + 1, updated_at = (SELECT at FROM _moving_at)
WHERE deleted_at IS NOT NULL AND EXISTS (
	SELECT 1 FROM _moving_tags w JOIN _moving_own o ON o.user_uuid = w.user_uuid AND o.name_key = w.name_key
	WHERE w.copy_uuid = copy_tags.copy_uuid AND o.tag_uuid = copy_tags.tag_uuid
);

INSERT INTO copy_tags (uuid, copy_uuid, tag_uuid, user_uuid, created_at, updated_at, revision, deleted_at)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-'
         || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
       w.copy_uuid, o.tag_uuid, w.user_uuid, a.at, a.at, 1, NULL
FROM _moving_tags w
JOIN _moving_own o ON o.user_uuid = w.user_uuid AND o.name_key = w.name_key
JOIN _moving_at a
WHERE NOT EXISTS (SELECT 1 FROM copy_tags l WHERE l.copy_uuid = w.copy_uuid AND l.tag_uuid = o.tag_uuid);

-- Each row written, in its member's change log: a tag before the links
-- that name it.
INSERT INTO _server_change_log (user_uuid, table_name, row_uuid, revision, operation, row_json, created_at)
SELECT g.user_uuid, 'tags', g.uuid, g.revision, 'upsert', json_object(
	'uuid', g.uuid, 'user_uuid', g.user_uuid, 'name', g.name, 'created_at', g.created_at,
	'updated_at', g.updated_at, 'revision', g.revision, 'deleted_at', g.deleted_at), a.at
FROM tags g JOIN _moving_at a ON g.updated_at = a.at
WHERE g.uuid IN (SELECT tag_uuid FROM _moving_own);

INSERT INTO _server_change_log (user_uuid, table_name, row_uuid, revision, operation, row_json, created_at)
SELECT l.user_uuid, 'copy_tags', l.uuid, l.revision, 'upsert', json_object(
	'uuid', l.uuid, 'copy_uuid', l.copy_uuid, 'tag_uuid', l.tag_uuid, 'user_uuid', l.user_uuid,
	'created_at', l.created_at, 'updated_at', l.updated_at, 'revision', l.revision, 'deleted_at', l.deleted_at), a.at
FROM copy_tags l JOIN _moving_at a ON l.updated_at = a.at
WHERE l.copy_uuid IN (SELECT copy_uuid FROM _moving_tags);

DROP TABLE _moving_own;
DROP TABLE _moving_tags;
DROP TABLE _moving_at;

DROP TABLE project_paper_tags;
DROP TABLE project_tags;
-- Only the links above pointed at a project's paper by this pair.
DROP INDEX uq_project_paper_scope;
