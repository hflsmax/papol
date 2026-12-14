-- Whether a project has its Boards and its Lounge: two choices of its
-- keeper's, both on to begin with, so every project is as it was. Turned
-- off, the thing is shown to no member and reached by no address; what it
-- held (the boards and their cards, the threads and their replies) is
-- kept, and is there again when it is turned back on.
ALTER TABLE projects ADD COLUMN shows_boards INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN shows_lounge INTEGER NOT NULL DEFAULT 1;
