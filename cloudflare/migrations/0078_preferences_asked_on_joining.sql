-- When a member said what they want of a project (its papers and boards in
-- their nook, its activity in their Lounge, their private shelves read by
-- it). Empty for someone who joined and has not been asked yet: the
-- project asks them when they first open it. Everyone already in a project
-- has had Manage's My preferences all along, so none of them is asked.
ALTER TABLE project_members ADD COLUMN chose_at TEXT;
UPDATE project_members SET chose_at = joined_at;
