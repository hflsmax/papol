-- Whoever uploads a PDF may ask that nobody else leave with a copy of it.
--
-- Some papers may be shown but not handed on: a chapter under copyright, a
-- draft its authors have not released. `no_download` is that request, on
-- the paper, since it is about the file and a paper is its file. It is
-- made when the paper is first uploaded, or by its uploader alone
-- afterwards, and it is never taken back: nothing turns a 1 here into a 0
-- (routes/papers.ts). The paper is read in the viewer as any
-- other is; what goes is every offer of the file itself, to anyone but
-- its uploader: the Download buttons, the copy with Papol's OCR in it,
-- the PDF's own address as a link, and its place in a data export.
--
-- A change to a synchronized table's shape, so the schema version moves:
-- a replica written under the old one is pulled again, and a build made
-- for the old one is told to update.

ALTER TABLE papers ADD COLUMN no_download BOOLEAN DEFAULT '0' NOT NULL;

UPDATE settings SET value = '9' WHERE "key" = 'schema_version';
