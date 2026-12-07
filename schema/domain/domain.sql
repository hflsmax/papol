-- The synchronized schema, shared by the server and the desktop replica.

CREATE TABLE IF NOT EXISTS shelves (
  uuid TEXT PRIMARY KEY NOT NULL,
  user_uuid TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS tags (
  uuid TEXT PRIMARY KEY NOT NULL,
  user_uuid TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS boards (
  uuid TEXT PRIMARY KEY NOT NULL,
  user_uuid TEXT NOT NULL,
  shelf_uuid TEXT REFERENCES shelves(uuid),
  name TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS board_groups (
  uuid TEXT PRIMARY KEY NOT NULL,
  board_uuid TEXT NOT NULL REFERENCES boards(uuid),
  kind TEXT NOT NULL DEFAULT 'booklet',
  title TEXT NOT NULL,
  header TEXT,
  auto_arrange INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_board_groups_board_uuid ON board_groups(board_uuid);

CREATE TABLE IF NOT EXISTS board_items (
  uuid TEXT PRIMARY KEY NOT NULL,
  board_uuid TEXT NOT NULL REFERENCES boards(uuid),
  group_uuid TEXT REFERENCES board_groups(uuid),
  kind TEXT NOT NULL,
  content TEXT,
  excerpt_text TEXT,
  file_path TEXT,
  sha256 TEXT,
  original_filename TEXT,
  mime_type TEXT,
  source_url TEXT,
  source_label TEXT,
  staged INTEGER NOT NULL DEFAULT 0,
  text_align TEXT NOT NULL DEFAULT 'left',
  position INTEGER NOT NULL DEFAULT 0,
  x REAL NOT NULL DEFAULT 0,
  y REAL NOT NULL DEFAULT 0,
  width REAL NOT NULL DEFAULT 300,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_board_items_board_uuid ON board_items(board_uuid);
CREATE INDEX IF NOT EXISTS ix_board_items_group_uuid ON board_items(group_uuid);

-- A paper is one PDF and what is known about it, and the digest of that PDF
-- is its key. Not a column beside a UUID: the only name it has. Everyone
-- holding the bytes arrives at the same answer without asking, which is why
-- a replica and the service can agree about which paper this is without
-- negotiating — and why two files printing one DOI are two papers.
CREATE TABLE IF NOT EXISTS papers (
  sha256 TEXT PRIMARY KEY NOT NULL,
  doi TEXT,
  title TEXT NOT NULL,
  authors TEXT,
  journal TEXT,
  year INTEGER,
  file_path TEXT NOT NULL,
  -- Whether the PDF may be downloaded: true unless whoever uploaded it
  -- asked that nobody else leave with a copy (a paper they may show but
  -- not hand on). Such a paper is read in the viewer as any paper is, and
  -- Papol offers the file to its uploader alone. Once false, it stays so.
  can_download INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS copies (
  uuid TEXT PRIMARY KEY NOT NULL,
  paper_sha256 TEXT NOT NULL REFERENCES papers(sha256),
  user_uuid TEXT NOT NULL,
  shelf_uuid TEXT REFERENCES shelves(uuid),
  summary TEXT,
  thought TEXT,
  is_author INTEGER NOT NULL DEFAULT 0,
  rating_expertise INTEGER,
  rating_reading INTEGER,
  rating_liking INTEGER,
  thought_public INTEGER NOT NULL DEFAULT 1,
  ratings_public INTEGER NOT NULL DEFAULT 1,
  summary_public INTEGER NOT NULL DEFAULT 0,
  tags_public INTEGER NOT NULL DEFAULT 0,
  -- Pinned by its user to the top of their nook. Theirs alone to see.
  pinned INTEGER NOT NULL DEFAULT 0,
  -- Whether the paper is kept in the nook. A copy not kept is one its
  -- user only read or wrote on: on no shelf, and listed nowhere here.
  kept INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_copies_paper_sha256 ON copies(paper_sha256);
CREATE INDEX IF NOT EXISTS ix_copies_shelf_uuid ON copies(shelf_uuid);

CREATE TABLE IF NOT EXISTS copy_tags (
  uuid TEXT PRIMARY KEY NOT NULL,
  copy_uuid TEXT NOT NULL REFERENCES copies(uuid),
  tag_uuid TEXT NOT NULL REFERENCES tags(uuid),
  user_uuid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  UNIQUE(copy_uuid, tag_uuid)
);
CREATE INDEX IF NOT EXISTS ix_copy_tags_copy_uuid ON copy_tags(copy_uuid);
CREATE INDEX IF NOT EXISTS ix_copy_tags_tag_uuid ON copy_tags(tag_uuid);

-- Everything a user leaves at a place on a paper: an anchor, a stroke of
-- ink, a clipped view. They differ in what they draw, not in what they are,
-- so they share a table and say which they are in `kind`. None of them
-- carries words: words at a place are a dig on that place.
--
-- The columns here are the ones every kind answers: whose it is, which
-- paper, which page. What is particular to one kind — a point, a polyline
-- and its nib, a source rectangle and where it sits — is geometry, stored as
-- JSON text in `body`.
CREATE TABLE IF NOT EXISTS annotations (
  uuid TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  user_uuid TEXT NOT NULL,
  paper_sha256 TEXT NOT NULL REFERENCES papers(sha256),
  -- Counted from 1. An anchor, ink and a clip are all on a page.
  page INTEGER,
  -- Several stored paths can be one logical mark: text painted across lines
  -- is drawn as separate strokes but picked up and erased as one.
  group_uuid TEXT,
  body TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_annotations_paper
  ON annotations(paper_sha256, user_uuid, kind);

-- What its writer wrote about a paper, or at a mark of theirs on one: a
-- dig of their own, outside any project. One per thing dug. What others
-- post in it, and a dig on a project's card, stay with the service.
--
-- No foreign keys: a dig may be on a paper its writer does not keep, which
-- a replica learns of only from the next snapshot, and it outlives the
-- mark it was written at, to come back with it.
CREATE TABLE IF NOT EXISTS digs (
  uuid TEXT PRIMARY KEY NOT NULL,
  user_uuid TEXT NOT NULL,
  paper_sha256 TEXT,
  -- The mark it is written at; NULL for a dig on the paper as a whole.
  annotation_uuid TEXT,
  text TEXT NOT NULL DEFAULT '',
  edited_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_digs_paper
  ON digs(paper_sha256, user_uuid);
