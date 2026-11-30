-- A friend request answered from its email.
--
-- `answer_token` is the secret in the link the request's email carries:
-- whoever holds it may answer that one request, Accept or Not now, with
-- no session. It opens nothing else and signs nobody in. A request made
-- before this has none until its reminder gives it one.
--
-- `reminded_at` is when the one reminder of a request still waiting was
-- sent (src/jobs/requests.ts): a request is reminded of once.
ALTER TABLE friendships ADD COLUMN answer_token VARCHAR(64);
ALTER TABLE friendships ADD COLUMN reminded_at DATETIME;
CREATE UNIQUE INDEX uq_friendships_answer_token ON friendships (answer_token) WHERE answer_token IS NOT NULL;
