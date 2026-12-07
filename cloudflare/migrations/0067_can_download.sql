-- Whoever uploads a PDF may ask that nobody else leave with a copy of it.
--
-- Some papers may be shown but not handed on: a chapter under copyright, a
-- draft its authors have not released. `can_download` is whether the
-- file may be downloaded: true of every paper until its uploader says
-- otherwise. It is on the paper, since it is about the file and a paper
-- is its file. The uploader says so when the paper is first uploaded, or
-- afterwards, and nobody else may; and it is never taken back: nothing
-- turns a 0 here into a 1 (routes/papers.ts). The paper is read in the viewer as any
-- other is; what goes is every offer of the file itself, to anyone but
-- its uploader: the Download buttons, the copy with Papol's OCR in it,
-- the PDF's own address as a link, and its place in a data export.
--
-- A change to a synchronized table's shape, so the schema version moves:
-- a replica written under the old one is pulled again, and a build made
-- for the old one is told to update.

ALTER TABLE papers ADD COLUMN can_download BOOLEAN DEFAULT '1' NOT NULL;

UPDATE settings SET value = '9' WHERE "key" = 'schema_version';
