# The analyzer

Written 2026-09-23. The analyzer reads a paper's references, the citations
that point at them, the links to its figures and tables, and its title
block, with hand-written rules about how papers are set, and answers in the
shapes the Worker stores (`Analysis` and `HeaderMetadata` in
`cloudflare/src/papers/reading.ts`). It replaced GROBID, whose trained model
got wrong what it was not trained on: it took lines of body text for figure
captions (and so dropped the mentions in them), merged two captions into
one, and pointed "Figure 21" at Figure 2. GROBID was removed on 2026-09-25.

It runs in the browser, not in the Worker: reading a PDF is CPU the Worker
does not have. The viewer reads each paper it opens in a Web Worker
(`viewer/src/paperReading.js`, `readingWorker.js`) and keeps the reading on
the device; the upload form and "Add to nook" read the title block
(`shared/printed.js`) and send it with the upload. Until 2026-09-27 it ran
on the NixOS host as a service the Worker called (`POST /analyze`,
`POST /header`); that service and what the Worker stored of its answers are
gone.

## Seeing what it read

The viewer's debug mode draws the reading over the paper itself: under the
nav bar's gear, for an admin, "Debug mode" (`viewer/src/debugMode.js`,
`debugBoxes.js`, `DebugLayer.jsx`). Every float, rule, statement, section
heading and footnote is a box in its kind's colour; every link is a patch
of the colour of what it leads to, with a line to its target where both
are on one page; a citation is a patch that names the references it
means; an outline heading is a dashed line where it stands. It draws only
what the viewer uses: a reference has no box, so none is drawn. The pointer on any of them lights what it leads to and
what leads to it, and the legend at the foot of the window counts each
kind, puts a kind away at a press, and says what is under the pointer.
`viewer/scripts/debug-shots.mjs` takes pictures of it on any PDF.

## How it reads

`analyzer/src/rules/`, one layer a file:

- `page.ts` — the PDF's text as positioned runs, through pdf.js (in the
  browser, the page's own; `pdf.ts` opens a file with unpdf for the scripts):
  each run's box, font size, and whether its font's name says bold or italic.
  A Type 3 font has no name (dvips set every Computer Modern face as one
  until the late 1990s, and pdf.js calls them all "Type3"), so each is
  named apart, "Type3/8", and a paper's headings are in a face of their
  own again (`layout.type3`); the ligatures such a font maps to no letter
  are read by the codes TeX keeps them at (`layout.type3-ligature`).
- `layout.ts` — runs into lines (clustered by baseline, then cut at gutters;
  superscripts and subscripts joined to their line; list labels set in a
  margin column joined to their text), page furniture set aside, and reading
  order by recursive XY-cut. Every page's text becomes one string, a *flow*,
  whose every character still knows where it was printed: rules match text,
  and their answers are boxes on the page. A scanned page — pictures
  covering it, its text OCR's — is read more loosely (`layout.scanned`):
  OCR sets each word a size or a baseline off its neighbours, so a row
  parts only at a real gutter.
- `ocr.ts` — a scanned page's words from a better eye. Where Papol holds
  Google's reading of a scan (`cloudflare/src/papers/ocr.ts`: an
  `ocr_paper` job sends the scanned pages to Document AI, fifteen a
  request, and keeps each page's lines and words beside the PDF as
  `uploads/<sha256>.ocr.json`), the viewer gives the rules those words as
  the page's runs in place of the text the scanner's OCR left in the PDF
  (`withOcr`). Each of Google's lines is one line — its words with the
  spaces Google read between them, every character placed inside its own
  word's box — and two such lines level with each other across a gutter
  stay two rows. Google says nothing of bold or italic, which captions
  ("**Table 1** Structure…"), statements ("*Definition:*") and headings
  are known by; each word takes its face from the scanner's own layer
  under it (`facesOf`), and a line is cut into runs where the face
  changes. A page printed sideways (a plate of figures set along
  the paper) Google reads turned upright, and the Worker keeps which way
  (`turned`, from what four lines in five say): the rules read it as
  the upright page it is, and every box found on it is turned back onto
  the paper at the end (`unturned`). On a scan a size is a guess, so a
  caption's paragraph there is followed by its step, a numbered
  reference keeps a second line read a point smaller, a drawing with no
  word in it is the blank band over its caption, and on a plate with no
  running text each label belongs to the caption nearest it down the
  page (`floats.ts`). A line's size and baseline are worked back from the box
  round its ink, and the sizes are settled across the paper: the text at
  the one size most of it read at, a line near that size set in it, and
  only a real difference (a title, small print) left. The viewer asks for the words when a library paper is
  mostly scans (`scannedPages`), reads the paper from its own text
  meanwhile, and reads it again when the words are in
  (`viewer/src/paperReading.js`). An upload sends for them sooner: the
  browser says which pages are scans as it sends the PDF
  (`scannedPagesIn`, by what each page draws; `shared/printed.js`), and
  the job is queued there and then. Off without the Worker's two Google
  secrets; no more than `counts.ocr_pages_per_month` pages are sent in a
  month.
  The same words go into a copy of the PDF when a scan is downloaded
  (`shared/ocrPdf.js`, asked for by `shared/pdfCopy.js`): on each page
  that was read, the text the scanner left unpainted is taken out and
  Google's words are set in its place, unpainted too, each over its ink
  as `shared/ocrText.js` places it in the viewer. The copy is made in the
  browser and kept nowhere; the upload is never changed.
- `scannedRules.ts` — a scanned paper's inference rules. A scan draws no
  bar, so nothing `inference.ts` goes by is there. What is there is the
  rule's name in brackets beside it, which the text cites in brackets:
  "(A3)", "(HinA)", "(embed)". On a scanned page a rule is read from that
  name where the text cites it or it shares a figure with one the text
  cites (`rule.scan.label`), and a name in brackets in running text links
  to it, a look-alike misreading included: "(Al)" for (A1), a Greek alpha
  for an A (`rule.scan.mention`). Its box is the row set level with the
  name up to the next name (`rule.scan.box`), and where the page was read
  with its formulas as formulas, each formula's own box: Google's math
  OCR returns a rule as one `\frac`, premises, bar and conclusion in one
  box, where the row alone lost (embed)'s conclusion and ran (trans) into
  the next column's equations. Both are now read right from the plain
  words as well: a line stacked hard over or under the row is the rule's,
  and a row does not jump the gutter between a page's columns unless its
  figure is set across both. So math OCR is off (`MATH` in
  `cloudflare/src/papers/ocr.ts`): on the library's five scans it changed
  no heading, reference, citation, figure or rule, only how a formula in
  a sentence is spelt, at four times the price a page. The rules
  `inference.ts` finds on a scanned page are dropped. A scan may also
  number its rules where another names them: "(1)" to "(9)" down a page,
  each heading its own lines, cited as "rule (4)" or "rules (2) and (3)".
  Such a count is kept as rules only where it runs from (1), is three or
  more long, and reaches as far as the highest number the text cites as a
  rule, so an equation's number and a worked example's "(1)(2)(3)" are
  not rules; a number links only where the text calls it a rule.
- `latex.ts` — a formula as Google's math OCR writes it, as the text the
  rules read: `\tau^{\prime}` is "τ′", a fraction its numerator, a slash
  and its denominator. Google runs a command into the letters after it
  (`\mapstoe`), so a command is the longest known one the letters begin
  with. The kept words mark a formula with where it reaches down the page
  (a fifth and sixth entry), which `ocr.ts` carries on the line's run.
- `floats.ts` — floats (figures, tables, boxes, algorithms, listings): each
  found by its caption ("Figure 3:", "Fig. 1 |", a bold "Fig. 1 (a)…") and
  sized by the `float.*` rules out of what the page paints (paths and
  images, read from pdf.js's operator list in `pdf.ts`) and the text set
  among it. A float is found by what bounds it, never by how far it
  reaches — a figure can be any height, with any space inside it. First
  the paper's type is measured (`float.type`): its text font, leading,
  measure, text area and columns. Running text is then recognised by that
  type (`float.prose`), and a float is everything that starts between its
  caption and the first bound on its usual side — running text, a heading,
  another caption, a float already sized — across the columns its caption
  is set across (`float.band`). One picture set over two captions level with
  each other is parted between them at the middle. A table reaches as far across as the rule
  nearest its caption, where that runs past the caption's columns. What a
  page paints is taken no further than the clip in force lets it show, and
  a page of more than 5,000 strokes has its small ones taken together
  square by square, four points a side (`page.ts`). Touching strokes are taken as one piece
  (`float.piece`). A frame around a caption, and an algorithm or booktabs
  table set between rules, are rules of their own: a table with a rule
  right under its caption runs to the last rule as wide, whatever its cells
  read as, unless a line set to the paper's measure comes between
  (`float.ruled`). Tables are sized
  before figures. Then the mentions of each in the text. A float is a box
  of its own (`paper_floats`); a link names the float it goes to, and the
  viewer brings the float's box into view a little below the middle of the
  window, across as well as down.
- `sections.ts` — numbered sections: each found by its heading (a line
  opening with a section number and a title, mostly bold or larger than the
  text, not inside a float, not a contents entry; `section.heading`), and
  the mentions of each ("Section 2.1", "Sections 3 and 4", "§3";
  `mention.section`). A number with no such heading takes the contents'
  heading of that number, one set apart only by capitals or a face of its
  own and kept by the paper's count (`section.heading-counted`). A section is stored as a float of kind `section`
  whose box is its heading, and the viewer takes a link to it to the top
  of the window, as the PDF's own section links do. On a scanned page a
  size is a guess and bold is often lost, so a heading is told by how it
  is set (`section.scanned`, `scannedTitle`): short of its column's width
  and clear of the lines above it, with a neighbour only in its own
  column counted as beside it. A title run on over its first paragraph
  with no gap below ("Ryle's Notion of Theory") is one too where it is
  set in Title Case, clear above or at the head of its column, and the
  text follows at the page's own leading.
- `statements.ts` — theorems, lemmas, definitions and proofs: where each
  opens (`statement.lead`), kept as a float whose box is that line, for the
  Navigator to mark. A definition is also read whole (`statement.whole`,
  the float's `whole`): its line and the lines after it down its column to
  the end of its paragraph, through a formula it displays. That is what
  the viewer shows where a term the reader defined is read
  (`viewer/src/definedTerms.js`). A mention of a definition, theorem,
  lemma, proposition or corollary by its number, the word whole or
  shortened ("Def. 3.1", "Lemmas 2 and 3", "Prop. 3.2";
  `mention.statement`), is a link to where that statement opens.
- `footnotes.ts` — footnotes: each note found at the foot of its page (a
  line smaller than the text opening with a raised number and then words,
  nothing at the text's size under it; `footnote.note`), and each raised
  number in the text whose note is on the same page (`footnote.marker`),
  unless the paper cites with raised numbers and it is a citation. A note
  is stored as a float of kind `footnote`.
- `bibliography.ts` — where the bibliography is (under its heading, down to
  a heading that ends it, kept only if it reads as one), where each entry
  begins (numbered, labelled, a hanging indent learned from the list, or
  gaps), and each entry's fields: DOI, arXiv id, year, authors, title. A
  scanned list whose numbers OCR misread ("[4]" as "[41", "[6]" as "PI")
  is read by where it is printed, and numbered in print order
  (`entry.scanned`).
  A list printed from a publisher's web page (Oxford Academic's chapters
  of a book) carries what the page sets among the entries, and none of it
  is an entry's: an icon after the heading, the chapter's details under it
  (`bibliography.chapter-head`), a row of links under each entry
  (`bibliography.finders`), the mark of where a printed page began
  (`bibliography.print-page`), and the next chapter's head, which ends the
  list (`bibliography.web-head`). The rows of links cut the page into
  regions, so a line set straight under another from the same edge is in
  its column whatever region each fell in.
- `citations.ts` — citation markers: bracketed or parenthesized numbers,
  superscripts, author–year (grouped and narrative), alpha labels. Every way
  is tried, and the paper's way is the one that names the most different
  entries. A marker is answered whole, as one citation: every entry it
  names, in print order, and a box for each line it is printed on — so
  "[3–5]" is one citation of three entries, and "Matsuda et al. 2007"
  broken over a line is one citation with two boxes. A range bracketed at
  each end, "[12]–[17]", is one marker too, citing every entry from the
  first to the last (`citation.bracket-range`). On a scanned page a
  bracketed number is also read as OCR may give it ("[ll]", "[22, 231.";
  `citation.bracket-scanned`). On a page read from Google's words, a
  lone bracketed number set against a letter or inside another bracket
  ("[3]fh", "[[3]]int") is the paper's notation, and so is that number
  alone wherever most of its brackets are so set
  (`citation.bracket-notation`).
- `paper.ts` — the whole, answering `Analysis` and a trace (`analyze.ts`
  reads a file with it, for the scripts and tests).
- `header.ts` — the title block, for the upload form (`HeaderMetadata`):
  below.

In the viewer (`viewer/src/references.js`), the analyzer's citations and
links come first; a PDF's own links fill in only where the analyzer found
nothing. Publishers often link only part of a marker — Nature the "66" of
"66–73", hyperref the "3b" of "Fig. 3b" — so the PDF's link is the lesser
reading wherever both exist.

## How the rules are kept

Every rule is registered once in `registry.ts`: an id (`stage.name`), what
it recognizes, why it exists (which kind of paper needed it), and — for a
pattern rule — examples it must match and must not. `test/rules.test.mjs`
holds every rule to its own examples. Everything the analyzer produces is
recorded in a trace against the rule that produced it, so a wrong answer on
a page names the rule to look at.

To fix a misreading: find the rule in the trace, add the text it got wrong
to that rule's `rejects` (or the text it missed to its `matches`), change
the rule until its examples pass, and rerun the corpus.

## The corpus

Every production PDF, read and drawn, is how a change is judged. It lives
in `analyzer/.corpus/` (not committed): `pdf/` the papers, `rules/`
the analyzer's answers, `shots/` the drawings.

    cd analyzer
    node scripts/run-script.mjs .corpus/pdf .corpus/rules            # a table: references, citations, links
    CHROME=… node scripts/overlay/render.mjs .corpus/pdf .corpus/rules .corpus/shots [sha…]   # body, floats and bibliography sheets
    node scripts/run-script.mjs lines <pdf> [pages] [grep]           # lines as the analyzer sees them
    node scripts/run-script.mjs bib <pdf> [n]                        # the bibliography as read
    node scripts/run-script.mjs floats <pdf> <page> ["figure 3"]     # how each float grew, and what stopped it

The drawings put citations in blue (tagged with the entry they name),
figure and table links in thin green, floats outlined in thick green, entries in
orange, captions in purple, over each page as pdf.js draws it.

On 2026-09-23, over all 43 papers: references matched GROBID's count on
most and exceeded it where GROBID missed entries (short URL entries, the
tail of a list); every paper with a numbered bibliography cites 95–100% of
its entries; author–year papers 82–100%; figure mentions GROBID dropped
("Figure 10" in the paper that started this) are linked.

On 2026-09-25 the viewer's figure jumps were spot-checked over 140 floats
on dev: 14 boxes were wrong, all in the rules — a box of the caption alone,
one cut inside its caption, two floats merged, a wrapped mention taken for
a caption. Each was fixed at its cause (caption.not-wrapped,
float.caption-overleaf, float.scanned, and narrower headings, rules, frames
and list labels); over the 49 papers, 43 boxes changed, each looked at
drawn (but the scanned paper's, which the overlay cannot draw), and no
reference, citation or link count moved but the ones the fixes meant to.
Left: CHI's running head, not furniture on every page, can sit at a
float's top (2b73920556, Fig. 15).

Known gaps: a caption set as part of an image, or a float with no caption,
is not found; unusual citation wording ("Plate 3") is not recognized.

## The title block

Written 2026-09-25. The upload form reads a paper's title, authors,
journal, year, DOI and arXiv id off its first three pages in the browser
and sends them with the upload; the Worker takes them when the browser read
no identifier, or one no index knows (`cloudflare/src/papers/extract.ts`).
`header.ts` reads them:

- the title is chosen from blocks before the abstract, scored by size
  relative to the body, page position, title-like text, nearby authors,
  subtitle shape, line breadth and agreement with plausible PDF metadata;
  banners, notices, names, affiliations and Elsevier mastheads are excluded,
  a title page may follow a cover leaf, and a low-confidence document falls
  back to the running head of later pages or plausible PDF metadata rather
  than inventing a title;
- the authors are the names under it before the abstract, split at commas,
  "and", affiliation marks and wide gaps, an affiliation ending its line;
  TeX's detached accents are put back on their letters; an IOP cover
  sheet's "To cite this article" line is taken instead;
- the year is a printed publication date or ©, a journal line's year, a
  "YYYY, Vol." line or the acceptance, and last an arXiv number's;
- the journal is an Elsevier masthead, a Nature or APS running line, an ACM
  reference paragraph's proceedings, or a known abbreviation;
- the DOI and arXiv id are found as the browser finds them
  (`shared/identifiers.js`).

It reads only the PDF: nothing is asked of any index, by the owner's
decision — a paper that prints no identifier keeps what its title block
says. (GROBID asked Crossref for such a DOI; over the 48 papers, that had
found one.)

Judged against the papers' rows in production, which are mostly what
Crossref says (`truth.json`, exported from D1):

    cd analyzer
    node scripts/run-script.mjs header .corpus/pdf [sha-prefix]     # ✓/✗ per field
    VERBOSE=1 node scripts/run-script.mjs header .corpus/pdf        # with every answer

To fetch them: `npx wrangler d1 execute papol --remote --json --command
"SELECT sha256, doi, title, authors, journal, year FROM papers WHERE
deleted_at IS NULL"` (authors parsed from JSON), each PDF with
`npx wrangler r2 object get papol-files/uploads/<sha256>.pdf --remote
--file <sha256>.pdf` (the bucket is private).

On 2026-09-25, over all 48 papers (a field counted where the row has it):
title 47/48 (GROBID 46), authors 44/47 (45), year 32/33 (32), DOI 37/37
(33), journal 21/30 (22 — GROBID's journal is Crossref's, looked up). The
misses: a book's title page; an author the draft lists and the published
paper does not; a name Crossref itself has garbled; an arXiv copy's year
beside the published one's. The journal matters least: it is kept only
when no index knows the paper.

Re-measured on 2026-10-01 over the 63-paper production corpus after title
blocks became scored hypotheses: title 63/63, authors 57/60, year 40/44,
DOI 46/48 and journal 13/55. The preceding largest-font selector read
61/63 titles and 53/60 author lists under the same comparison. Of the three
remaining author differences, one PDF prints an author absent from its
catalogue row, one catalogue row names an author absent from the PDF, and
one scan exposes no author text to the parser.
