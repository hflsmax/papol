-- Each member gives each of their projects a colour of their own: in
-- their nook the project's papers and boards are listed beside their
-- own, each marked with it. The colour is the member's, not the
-- project's: two members of one project may see it in different
-- colours, as two users colour their shelves apart. Given on joining,
-- theirs to change.
--
-- Those already in projects are given one colour per project from the
-- same palette the server draws from on joining (PROJECT_COLORS in
-- routes/projects.ts), in the order they joined, so one member's first
-- eight projects all differ.
ALTER TABLE project_members ADD COLUMN color VARCHAR(7) DEFAULT '#c0623f' NOT NULL;

UPDATE project_members SET color = CASE (
    SELECT count(*) FROM project_members earlier
    WHERE earlier.user_uuid = project_members.user_uuid
      AND (earlier.joined_at < project_members.joined_at
        OR (earlier.joined_at = project_members.joined_at AND earlier.uuid < project_members.uuid))
  ) % 8
  WHEN 0 THEN '#c0623f'
  WHEN 1 THEN '#8463b8'
  WHEN 2 THEN '#2f8f86'
  WHEN 3 THEN '#c24f7a'
  WHEN 4 THEN '#4f7cc0'
  WHEN 5 THEN '#7a8a2e'
  WHEN 6 THEN '#b04a4a'
  ELSE '#5a5fb8'
END;
