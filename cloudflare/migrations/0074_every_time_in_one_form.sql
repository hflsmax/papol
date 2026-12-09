-- Every time is written one way: 2026-12-09T19:30:16.123Z.
--
-- That is how the Worker writes a time (now() in src/db.ts), and such
-- times sort as text in the order they happened, so a query compares and
-- orders them as they are, and an index on them is read in order. Rows
-- from before the Worker, and the ones migrations 0035 and 0049 wrote
-- with CURRENT_TIMESTAMP, hold other forms (a space for the T, no Z,
-- microseconds), which sort apart from the rest: '2026-12-09 19:30:16'
-- is before every '2026-12-09T…' of the same day. The admin's page read
-- its dates through julianday() to be right about them, and no index can
-- answer that.
--
-- Each is the same instant, written again; SQLite reads a time that
-- names no zone as UTC, as those rows meant it. A row already in the form
-- is not written, and neither is a value that is no time at all
-- (strftime answers NULL for it, which nothing is unequal to).
UPDATE _server_change_log SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE _server_clients SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', last_seen_at) WHERE last_seen_at != strftime('%Y-%m-%dT%H:%M:%fZ', last_seen_at);
UPDATE activity SET started_at = strftime('%Y-%m-%dT%H:%M:%fZ', started_at) WHERE started_at != strftime('%Y-%m-%dT%H:%M:%fZ', started_at);
UPDATE activity SET ended_at = strftime('%Y-%m-%dT%H:%M:%fZ', ended_at) WHERE ended_at != strftime('%Y-%m-%dT%H:%M:%fZ', ended_at);
UPDATE admin_message_deliveries SET dismissed_at = strftime('%Y-%m-%dT%H:%M:%fZ', dismissed_at) WHERE dismissed_at != strftime('%Y-%m-%dT%H:%M:%fZ', dismissed_at);
UPDATE admin_messages SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE annotations SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE annotations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE annotations SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE applied_mutations SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE auth_tokens SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE auth_tokens SET last_used_at = strftime('%Y-%m-%dT%H:%M:%fZ', last_used_at) WHERE last_used_at != strftime('%Y-%m-%dT%H:%M:%fZ', last_used_at);
UPDATE auth_tokens SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', revoked_at) WHERE revoked_at != strftime('%Y-%m-%dT%H:%M:%fZ', revoked_at);
UPDATE board_groups SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE board_groups SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE board_groups SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE board_items SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE board_items SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE board_items SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE boards SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE boards SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE boards SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE copies SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE copies SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE copies SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE copy_news SET thought_at = strftime('%Y-%m-%dT%H:%M:%fZ', thought_at) WHERE thought_at != strftime('%Y-%m-%dT%H:%M:%fZ', thought_at);
UPDATE copy_news SET rated_at = strftime('%Y-%m-%dT%H:%M:%fZ', rated_at) WHERE rated_at != strftime('%Y-%m-%dT%H:%M:%fZ', rated_at);
UPDATE copy_tags SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE copy_tags SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE copy_tags SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE defined_terms SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE dig_mentions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE dig_posts SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE dig_posts SET edited_at = strftime('%Y-%m-%dT%H:%M:%fZ', edited_at) WHERE edited_at != strftime('%Y-%m-%dT%H:%M:%fZ', edited_at);
UPDATE dig_reactions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE digs SET edited_at = strftime('%Y-%m-%dT%H:%M:%fZ', edited_at) WHERE edited_at != strftime('%Y-%m-%dT%H:%M:%fZ', edited_at);
UPDATE digs SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE digs SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE digs SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE email_held SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE error_logs SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE feedback SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE friend_suggestions SET hidden_at = strftime('%Y-%m-%dT%H:%M:%fZ', hidden_at) WHERE hidden_at != strftime('%Y-%m-%dT%H:%M:%fZ', hidden_at);
UPDATE friend_suggestions SET mailed_at = strftime('%Y-%m-%dT%H:%M:%fZ', mailed_at) WHERE mailed_at != strftime('%Y-%m-%dT%H:%M:%fZ', mailed_at);
UPDATE friendships SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE friendships SET answered_at = strftime('%Y-%m-%dT%H:%M:%fZ', answered_at) WHERE answered_at != strftime('%Y-%m-%dT%H:%M:%fZ', answered_at);
UPDATE jobs SET run_at = strftime('%Y-%m-%dT%H:%M:%fZ', run_at) WHERE run_at != strftime('%Y-%m-%dT%H:%M:%fZ', run_at);
UPDATE jobs SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE jobs SET started_at = strftime('%Y-%m-%dT%H:%M:%fZ', started_at) WHERE started_at != strftime('%Y-%m-%dT%H:%M:%fZ', started_at);
UPDATE jobs SET finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', finished_at) WHERE finished_at != strftime('%Y-%m-%dT%H:%M:%fZ', finished_at);
UPDATE link_previews SET fetched_at = strftime('%Y-%m-%dT%H:%M:%fZ', fetched_at) WHERE fetched_at != strftime('%Y-%m-%dT%H:%M:%fZ', fetched_at);
UPDATE notifications SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE paper_references SET resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ', resolved_at) WHERE resolved_at != strftime('%Y-%m-%dT%H:%M:%fZ', resolved_at);
UPDATE papers SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE papers SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE papers SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE password_resets SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE password_resets SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', expires_at) WHERE expires_at != strftime('%Y-%m-%dT%H:%M:%fZ', expires_at);
UPDATE password_resets SET used_at = strftime('%Y-%m-%dT%H:%M:%fZ', used_at) WHERE used_at != strftime('%Y-%m-%dT%H:%M:%fZ', used_at);
UPDATE project_asks SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE project_asks SET declined_at = strftime('%Y-%m-%dT%H:%M:%fZ', declined_at) WHERE declined_at != strftime('%Y-%m-%dT%H:%M:%fZ', declined_at);
UPDATE project_boards SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE project_invitations SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE project_invitations SET declined_at = strftime('%Y-%m-%dT%H:%M:%fZ', declined_at) WHERE declined_at != strftime('%Y-%m-%dT%H:%M:%fZ', declined_at);
UPDATE project_invitations SET withdrawn_at = strftime('%Y-%m-%dT%H:%M:%fZ', withdrawn_at) WHERE withdrawn_at != strftime('%Y-%m-%dT%H:%M:%fZ', withdrawn_at);
UPDATE project_member_reads SET seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', seen_at) WHERE seen_at != strftime('%Y-%m-%dT%H:%M:%fZ', seen_at);
UPDATE project_members SET joined_at = strftime('%Y-%m-%dT%H:%M:%fZ', joined_at) WHERE joined_at != strftime('%Y-%m-%dT%H:%M:%fZ', joined_at);
UPDATE project_members SET seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', seen_at) WHERE seen_at != strftime('%Y-%m-%dT%H:%M:%fZ', seen_at);
UPDATE project_papers SET added_at = strftime('%Y-%m-%dT%H:%M:%fZ', added_at) WHERE added_at != strftime('%Y-%m-%dT%H:%M:%fZ', added_at);
UPDATE projects SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE projects SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE projects SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE sharables SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE sharables SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', revoked_at) WHERE revoked_at != strftime('%Y-%m-%dT%H:%M:%fZ', revoked_at);
UPDATE shelves SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE shelves SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE shelves SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE tags SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE tags SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) WHERE updated_at != strftime('%Y-%m-%dT%H:%M:%fZ', updated_at);
UPDATE tags SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE thread_mentions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE thread_reactions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE thread_replies SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE thread_replies SET edited_at = strftime('%Y-%m-%dT%H:%M:%fZ', edited_at) WHERE edited_at != strftime('%Y-%m-%dT%H:%M:%fZ', edited_at);
UPDATE threads SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE threads SET edited_at = strftime('%Y-%m-%dT%H:%M:%fZ', edited_at) WHERE edited_at != strftime('%Y-%m-%dT%H:%M:%fZ', edited_at);
UPDATE user_hints SET at = strftime('%Y-%m-%dT%H:%M:%fZ', at) WHERE at != strftime('%Y-%m-%dT%H:%M:%fZ', at);
UPDATE user_presence SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', last_seen_at) WHERE last_seen_at != strftime('%Y-%m-%dT%H:%M:%fZ', last_seen_at);
UPDATE user_states SET at = strftime('%Y-%m-%dT%H:%M:%fZ', at) WHERE at != strftime('%Y-%m-%dT%H:%M:%fZ', at);
UPDATE users SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at) WHERE created_at != strftime('%Y-%m-%dT%H:%M:%fZ', created_at);
UPDATE users SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) WHERE deleted_at != strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at);
UPDATE users SET room_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', room_seen_at) WHERE room_seen_at != strftime('%Y-%m-%dT%H:%M:%fZ', room_seen_at);
UPDATE users SET lounge_mailed_at = strftime('%Y-%m-%dT%H:%M:%fZ', lounge_mailed_at) WHERE lounge_mailed_at != strftime('%Y-%m-%dT%H:%M:%fZ', lounge_mailed_at);
