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

-- A dig is on a card, in a project or on a mark only sometimes, and most
-- digs name none of them. An index on such a column held every dig under
-- NULL, and SQLite took "board_item_uuid IS NULL" for something to look up
-- in it: the Lounge (routes/room.ts), asked again for every dot, read
-- nearly every dig that way. Holding only the digs that name one, each
-- still answers its foreign key and "= ?", and the Lounge starts from the
-- reader's friends.
DROP INDEX ix_digs_board_item_uuid;
CREATE INDEX ix_digs_board_item_uuid ON digs (board_item_uuid) WHERE board_item_uuid IS NOT NULL;
DROP INDEX ix_digs_project_uuid;
CREATE INDEX ix_digs_project_uuid ON digs (project_uuid) WHERE project_uuid IS NOT NULL;
DROP INDEX ix_digs_annotation_uuid;
CREATE INDEX ix_digs_annotation_uuid ON digs (annotation_uuid) WHERE annotation_uuid IS NOT NULL;

-- A dig's posts are asked for since a day, and counted since its reader
-- last looked (routes/room.ts, routes/digs.ts, routes/projects.ts).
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
