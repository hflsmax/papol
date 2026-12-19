-- A shelf that asks for the reading aids of whatever is put on it.
--
-- Someone the admin chose to have aids prepared (migration 0075) may say
-- of any of their shelves that a paper put on it has its aids prepared
-- without their asking: `shelf_aids` holds a row for each shelf that says
-- so. It is their say only while they are chosen; taken back, the row
-- stays and is not acted on.
--
-- The Worker never opens a PDF: the aids are written from the pages' text
-- as a reader's own browser reads it (papers/aids.ts). So a paper put on
-- such a shelf is marked as waiting (`aids_wanted`, a row a user and a
-- paper), and that user's browser sends the text the next time it has
-- their nook or the paper open. The row goes when the writing is set
-- going, or when there turns out to be nothing to prepare.
--
-- Only papers put on the shelf after it says so are marked: turning it on
-- asks for nothing already there.
--
-- Neither table is synchronized, so the schema version stays; and both go
-- with their user.
CREATE TABLE shelf_aids (
	shelf_uuid VARCHAR(36) NOT NULL,
	user_uuid VARCHAR(36) NOT NULL,
	created_at DATETIME NOT NULL,
	PRIMARY KEY (shelf_uuid),
	FOREIGN KEY(shelf_uuid) REFERENCES shelves (uuid),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid)
) WITHOUT ROWID;
CREATE INDEX ix_shelf_aids_user_uuid ON shelf_aids (user_uuid);

CREATE TABLE aids_wanted (
	user_uuid VARCHAR(36) NOT NULL,
	paper_sha256 VARCHAR(64) NOT NULL,
	created_at DATETIME NOT NULL,
	PRIMARY KEY (user_uuid, paper_sha256),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid)
) WITHOUT ROWID;
