-- The indexes the queries ask for, and none that say what another says.
--
-- An index is kept on every write to its table, so one no query reads is
-- all cost; and a query no index answers reads the whole table.

-- Annotations are always asked for as one user's on one paper
-- (routes/annotations.ts, papers/detail.ts, the strokes of a dig's ink in
-- routes/projects.ts). With an index on each column alone, that read every
-- annotation the user had made on any paper. No query asks by kind or by
-- page alone. `ix_annotations_paper_sha256` stays for the foreign key.
DROP INDEX ix_annotations_kind;
DROP INDEX ix_annotations_page;
DROP INDEX ix_annotations_user_uuid;
CREATE INDEX ix_annotations_user_uuid ON annotations (user_uuid, paper_sha256);

-- The last job under a key (papers/aids.ts, papers/ocr.ts) and the jobs of
-- a kind since a day (the month's pages, a user's aids today) each read
-- every job there ever was: the one index on "key" holds live jobs only.
CREATE INDEX ix_jobs_key ON jobs ("key", created_at) WHERE "key" IS NOT NULL;
CREATE INDEX ix_jobs_kind ON jobs (kind, created_at);

-- An inbox is its user's lines, newest first (routes/inbox.ts): read off
-- the index in that order, not all gathered and sorted for the first few.
DROP INDEX ix_notifications_user_uuid;
CREATE INDEX ix_notifications_user_uuid ON notifications (user_uuid, created_at, uuid);

-- The Lounge is what was done in the last month (routes/room.ts), and it
-- is asked again for every dot: the digs since a day, where every dig was
-- read. A dig's posts are asked for since a day too, and counted since
-- its reader last looked (routes/digs.ts, routes/projects.ts).
CREATE INDEX ix_digs_created_at ON digs (created_at);
DROP INDEX ix_dig_posts_dig_uuid;
CREATE INDEX ix_dig_posts_dig_uuid ON dig_posts (dig_uuid, created_at);

-- A paper is looked for by its DOI when one is uploaded (papers/extract.ts)
-- and by its file when an upload is let go (routes/papers.ts).
CREATE INDEX ix_papers_doi ON papers (lower(trim(doi)));
CREATE INDEX ix_papers_file_path ON papers (file_path);

-- Each of these says again what its table's primary key or UNIQUE
-- constraint already says, whole or as its first columns: SQLite keeps an
-- index for every such constraint, and it serves the foreign key and
-- every query the second index did.
DROP INDEX ix__server_clients_user_uuid;
DROP INDEX ix_admin_message_deliveries_message_uuid;
DROP INDEX ix_applied_mutations_user_uuid;
DROP INDEX ix_copies_paper_sha256;
DROP INDEX ix_copy_tags_copy_uuid;
DROP INDEX ix_defined_terms_user_uuid;
DROP INDEX ix_email_preferences_user_uuid;
DROP INDEX ix_friend_suggestions_user_uuid;
DROP INDEX ix_project_asks_project_uuid;
DROP INDEX ix_project_boards_board_uuid;
DROP INDEX ix_project_invitations_project_uuid;
DROP INDEX ix_project_member_reads_member_uuid;
DROP INDEX ix_project_members_project_uuid;
DROP INDEX ix_project_papers_project_uuid;
DROP INDEX ix_shelves_user_uuid;
DROP INDEX ix_tags_user_uuid;
DROP INDEX ix_user_hints_user_uuid;
DROP INDEX ix_user_presence_user_uuid;
DROP INDEX ix_user_states_user_uuid;
