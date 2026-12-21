-- Which papers have reading aids kept.
--
-- A paper's aids are a file beside its PDF (papers/aids.ts), and a list
-- of papers cannot ask the bucket about each of its rows. `paper_aids`
-- holds a row for each paper whose aids are kept, with the version they
-- were written under: only the current version's are shown, so only its
-- rows count. The row is written with the file, and when a reader's
-- viewer is told the aids are ready and it is missing (aids kept before
-- this table was); it goes with the file when the paper is dropped.
--
-- Not synchronized, so the schema version stays.
CREATE TABLE paper_aids (
	paper_sha256 VARCHAR(64) NOT NULL,
	version INTEGER NOT NULL,
	created_at DATETIME NOT NULL,
	PRIMARY KEY (paper_sha256)
) WITHOUT ROWID;
