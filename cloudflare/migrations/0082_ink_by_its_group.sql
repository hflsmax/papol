-- The strokes of one mark of ink, found by the group they were drawn as.
--
-- A dig on a mark of ink is listed with every stroke of that mark, so the
-- list can draw it. The strokes were found by going through all the ink
-- their writer has on the paper, once for each such dig: a paper with a
-- few hundred strokes and a few dozen digs on them read thousands of rows
-- to list them. By its group, a mark's strokes are all that is read.
CREATE INDEX ix_annotations_group_uuid ON annotations (group_uuid) WHERE group_uuid IS NOT NULL;
