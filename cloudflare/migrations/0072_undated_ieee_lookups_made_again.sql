-- A paper whose publisher deposited no date is now dated by the year its
-- proceedings are named for (src/papers/bibliography.ts, yearNamed), not
-- by the day its record was filed. What was looked up before is kept on
-- the row, so a lookup that may carry a filing year is forgotten here and
-- made again when the reference is next opened. Those are IEEE's
-- (10.1109), where the undated records are, and only the ones whose year
-- is not the one the reference prints, or is missing.
UPDATE paper_references
SET resolved_status = NULL, resolution = NULL, resolved_at = NULL
WHERE resolved_status = 'ok' AND json_valid(resolution) AND year IS NOT NULL
  AND lower(json_extract(resolution, '$.doi')) LIKE '10.1109/%'
  AND json_extract(resolution, '$.year') IS NOT year;
