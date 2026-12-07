-- A dig has no phase any more. Digging, Gold and Stashed were a second
-- thing to keep in order beside the digs themselves, and a stashed dig
-- went missing from the page it was written on.
--
-- Every dig is kept, with its words and its posts: one that was stashed or
-- gold is a dig like any other again, shown wherever digs are. Which phase
-- it stood in is not kept.
--
-- Only a dig still digging raised news, so a stashed or gold one may hold
-- writing its project's members were never told of. That writing is old by
-- now: it is marked seen for each of them, rather than every such dig
-- turning up as new on the day the phases go.
INSERT INTO project_member_reads (member_uuid, item_kind, item_uuid, seen_at)
SELECT m.uuid, 'dig', d.uuid, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM digs d
JOIN project_members m ON m.project_uuid = d.project_uuid
	OR (d.project_uuid IS NULL AND d.paper_sha256 IN (
		SELECT pp.paper_sha256 FROM project_papers pp WHERE pp.project_uuid = m.project_uuid))
WHERE d.phase != 'digging'
ON CONFLICT(member_uuid, item_kind, item_uuid) DO UPDATE SET seen_at = max(seen_at, excluded.seen_at);

-- `digs` is synchronized, and loses a column a replica was sent. A replica
-- writes the columns of the row it is given and no others, so one that
-- still has the column leaves it at its default; nothing reads it. The
-- schema version stays.
ALTER TABLE digs DROP COLUMN phase;
