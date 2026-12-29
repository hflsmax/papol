-- The posts on X read since 0090 were not read whole: X refused the
-- Worker, and the embed's first words were kept in their place. They are
-- forgotten, so each is read again, through FxTwitter, the next time a
-- thread that carries it is opened.
--
-- `link_previews` is not synchronized, so the schema version stays.
DELETE FROM link_previews WHERE site = 'X' AND posted_at IS NULL;
