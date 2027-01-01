-- Joining a project asks nothing: a newcomer has it listed in their nook
-- and their Lounge from the start, and changes that in Manage. When a
-- member answered is no longer kept.
ALTER TABLE project_members DROP COLUMN chose_at;
