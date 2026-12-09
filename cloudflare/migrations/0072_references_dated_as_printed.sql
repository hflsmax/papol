-- A reference's work is dated as the reference prints it
-- (src/papers/resolve.ts, asPrinted): an index's year is whatever its
-- publisher deposited, and for want of that the year the record was
-- filed, which made Myers and Liskov's 1998 Oakland paper "2002". What
-- was looked up before is kept on the row, so the rows already there are
-- dated the same way here. A printed year more than a decade from the
-- index's is taken for a misreading, as the resolver takes it.
UPDATE paper_references
SET resolution = json_set(resolution, '$.year', year)
WHERE resolved_status = 'ok' AND json_valid(resolution) AND year BETWEEN 1500 AND 2100
  AND (json_extract(resolution, '$.year') IS NULL
    OR (json_extract(resolution, '$.year') <> year AND abs(json_extract(resolution, '$.year') - year) <= 10));
