import React, { useEffect, useRef, useState } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import { editThread, editThreadReply, getThread, getThreadLinkPreviews, removeThread, removeThreadReply, replyInThread, threadPlacePath } from '../../../shared/api/friends.js';
import { confirmAction } from '../../../shared/confirmAction';
import BackLink from '../../../shared/ui/BackLink.jsx';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { Said } from '../../../shared/ui/Said.jsx';
import { when } from '../../../shared/ui/Talk.jsx';
import { appPath, backendPath } from '../base';
import { formatAuthors } from '../paperFormat';
import { keep, kept } from '../lastMember';
import { withThread } from '../loungeStore';
import ThreadComposer from '../../../shared/ui/ThreadComposer.jsx';

/**
 * A thread's jacket: the one screen a thread has.
 *
 * A thread is found in the Lounge and opened here, as a paper and a board
 * open on theirs: the passage or the picture it started from, the paper
 * and the way back to that place in it (a thread started in the Lounge
 * itself has neither), everything said, and a box to
 * reply in. Free talk: no votes, nothing counted for approval.
 *
 * Whoever sees the thread sets an emoji on it, or on a reply: drawn as a
 * chip under what it is on.
 *
 * What was said is reworded in place by whoever said it: the starter's
 * own words and each reply, with the pencil a dig's post has. What was
 * selected in the paper and what was attached stay as sent.
 *
 * A reply is written as a thread is started (shared/ui/ThreadComposer.jsx): words
 * with the bar's marks, and pictures and files attached. A friend named
 * in what was said ("@Ana Reyes") is a link to their nook; whoever writes
 * names the friends of theirs who see the thread, which the thread says.
 *
 * A link in what was said is shown under the words that carry it as the
 * page it leads to describes itself: a post on X or Bluesky, a video, an
 * article, with its site, title, first lines and picture (LinkCards).
 * Its address in the words is then written as its site alone, the whole of it shown
 * on resting there; a link with no card keeps its address as written.
 *
 * A thread lives in the Lounge alone, so Back always leads there. One
 * started in a project's lounge lives in that lounge instead
 * (ProjectLounge.jsx draws this jacket there): opened anywhere else, it
 * hands the reader on to it (`onProject`).
 */

const metaOf = (paper) => [formatAuthors(paper.authors), paper.year, paper.journal].filter(Boolean).join(' · ');

// The Lounge as last read, kept in step with what was done here, so
// stepping back shows the thread as it now stands, or gone.
function tellLounge(uuid, next) {
  const room = kept('room');
  if (room?.rows) keep('room', { ...room, rows: withThread(room.rows, uuid, next) });
}

export default function ThreadJacket({
  threadUuid, currentUser, onBack, backHref, backLabel = 'Lounge', hideBack = false, onRemoved, onProject = null,
}) {
  const [thread, setThread] = useState(() => kept(`thread:${threadUuid}`));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  // What is being reworded: the thread's uuid for its starter's words, or
  // a reply's, with the words so far.
  const [editing, setEditing] = useState(null);
  // The thread as last drawn, for a reaction answered after another was set.
  const latest = useRef(thread);
  latest.current = thread;

  useEffect(() => {
    let gone = false;
    setThread(kept(`thread:${threadUuid}`));
    setError(null);
    setEditing(null);
    getThread(threadUuid)
      .then((found) => { if (!gone) setThread(found); })
      .catch((err) => { if (!gone) setError(err?.message || String(err)); });
    return () => { gone = true; };
  }, [threadUuid]);

  useEffect(() => {
    if (thread?.uuid === threadUuid) keep(`thread:${threadUuid}`, thread);
  }, [thread, threadUuid]);

  // A project's thread is read in that project's lounge.
  const elsewhere = Boolean(onProject) && thread?.uuid === threadUuid && Boolean(thread.project);
  useEffect(() => {
    if (elsewhere) onProject(thread);
  }, [elsewhere]);

  // The links in what was said, as their pages describe themselves: asked
  // for once the thread is read, and again when its words change. As last
  // read meanwhile; a link that cannot be read is the link alone.
  const [links, setLinks] = useState(() => kept(`thread-links:${threadUuid}`) ?? {});
  const said = thread?.uuid === threadUuid
    ? JSON.stringify([thread.words, ...thread.replies.map((reply) => reply.body)].map((words) => (/https?:\/\//.test(words ?? '') ? words : null)))
    : null;
  useEffect(() => { setLinks(kept(`thread-links:${threadUuid}`) ?? {}); }, [threadUuid]);
  useEffect(() => {
    if (!said || !said.includes('http')) return undefined;
    let gone = false;
    getThreadLinkPreviews(threadUuid)
      .then((found) => { if (!gone) { setLinks(found); keep(`thread-links:${threadUuid}`, found); } })
      .catch(() => {});
    return () => { gone = true; };
  }, [threadUuid, said]);

  const back = !hideBack && (
    <BackLink className="back-button" href={backHref} onBack={onBack}>&larr; {backLabel}</BackLink>
  );

  if (error && !thread) {
    return (
      <div className="board-jacket thread-jacket">
        {back}
        <div className="panel"><div className="error" role="alert">{error}</div></div>
      </div>
    );
  }
  if (!thread || elsewhere) return <div className="loading"><Working label="Loading thread…" /></div>;

  const { paper } = thread;
  const picture = thread.picture_url && (thread.picture_url.startsWith('/') ? backendPath(thread.picture_url) : thread.picture_url);
  // A thread started in the Lounge itself came from no paper: it has
  // no passage, and no place to open.
  const placePath = threadPlacePath(thread);
  const place = placePath && appPath(placePath);
  const from = Boolean(thread.excerpt || picture);
  const replies = thread.replies.length;
  const attached = thread.files ?? [];

  const act = async (work) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (err) { setError(err?.message || String(err)); } finally { setBusy(false); }
  };
  // The thread as it now stands, with the paper it was read with.
  const changed = (next) => {
    setThread({ ...next, paper: next.paper ?? paper, mentionable: next.mentionable ?? latest.current?.mentionable });
    tellLounge(thread.uuid, next);
  };
  // The friends of the reader's who see this thread (in a project's
  // lounge, its other members): whom they can name here.
  const people = thread.mentionable ?? [];
  const send = async ({ words, files, mentions }) => {
    setError(null);
    changed(await replyInThread(thread.uuid, words ?? '', files, mentions));
  };
  const remove = async () => {
    if (!(await confirmAction(replies ? 'Remove this thread and its replies?' : 'Remove this thread?', { confirmLabel: 'Remove', destructive: true }))) return;
    act(async () => {
      await removeThread(thread.uuid);
      tellLounge(thread.uuid, null);
      onRemoved?.();
    });
  };
  // The rewording of one thing said, for its row. A thread's own words
  // can be emptied where the passage, the clip or a file is left to read.
  const edit = (uuid, mayBeEmpty = false) => {
    if (editing?.uuid !== uuid) return null;
    const text = editing.body.trim();
    const ready = !busy && (mayBeEmpty || Boolean(text));
    return {
      body: editing.body, ready,
      change: (next) => setEditing({ uuid, body: next }),
      cancel: () => setEditing(null),
      save: (mentions = []) => {
        if (!ready) return;
        act(async () => {
          changed(uuid === thread.uuid ? await editThread(uuid, text, mentions) : await editThreadReply(uuid, text, mentions));
          setEditing(null);
        });
      },
    };
  };
  const editingWords = edit(thread.uuid, from || attached.length > 0);
  // The emoji set on the thread itself, or on one reply, as they now stand.
  const onThread = {
    kind: 'thread', uuid: thread.uuid, reactions: thread.reactions ?? [],
    onChanged: (reactions) => changed({ ...latest.current, reactions }),
  };
  const onReply = (reply) => ({
    kind: 'reply', uuid: reply.uuid, reactions: reply.reactions ?? [],
    onChanged: (reactions) => changed({ ...latest.current, replies: latest.current.replies.map((r) => (r.uuid === reply.uuid ? { ...r, reactions } : r)) }),
  });
  const takeBack = async (reply) => {
    if (!(await confirmAction('Delete this reply?', { confirmLabel: 'Delete', destructive: true }))) return;
    act(async () => changed(await removeThreadReply(reply.uuid)));
  };

  return (
    <div className="board-jacket thread-jacket">
      {back}
      <div className="panel">
        <section className="board-jacket-section thread-jacket-said" aria-label="What was said">
          {/* Whoever started the thread leads it, over all of it: then the
              passage or the clip it started from and its paper, then their
              words. It is the thread's subject, set apart from the
              replies, which are counted on a line of their own. */}
          <ol className="talk-posts thread-jacket-opening">
            <Said
              react={onThread} actionsLabel="Thread actions"
              user={thread.user} at={thread.created_at} mine={thread.is_mine} words={thread.words} files={attached} links={links[thread.uuid]} mentions={thread.mentions} people={people}
              editLabel={thread.words ? 'Edit your words' : 'Add words of your own'} onEdit={() => setEditing({ uuid: thread.uuid, body: thread.words ?? '' })} edit={editingWords}
              removeLabel={replies ? 'Remove this thread, and its replies with it' : 'Remove this thread'} onRemove={remove}
              lead={(from || paper) && (
                <div className="thread-jacket-origin">
                  {from && (
                    <figure className="thread-jacket-from">
                      {thread.excerpt && <blockquote>{thread.excerpt}</blockquote>}
                      {picture && <img src={picture} alt={`A clip from page ${thread.page}`} />}
                    </figure>
                  )}
                  {/* The paper and page are the way to that place in it. */}
                  {paper && (() => {
                    const cited = (
                      <>
                        <span className="thread-jacket-paper-title"><PaperTitle title={paper.title} />, page {thread.page}</span>
                        {metaOf(paper) && <span className="thread-jacket-paper-meta">{metaOf(paper)}</span>}
                      </>
                    );
                    return place
                      ? <a className="thread-jacket-paper" href={place} title="Open in the paper">{cited}</a>
                      : <p className="thread-jacket-paper">{cited}</p>;
                  })()}
                </div>
              )}
            />
          </ol>
          {replies > 0 && <h3 className="thread-jacket-replies-head">{replies} {replies === 1 ? 'reply' : 'replies'}</h3>}
          <ol className="talk-posts thread-jacket-replies">
            {thread.replies.map((reply) => (
              <Said
                key={reply.uuid} react={onReply(reply)} user={reply.user} at={reply.created_at} mine={reply.is_mine} words={reply.body}
                files={reply.files} links={links[reply.uuid]} mentions={reply.mentions} people={people}
                editLabel="Edit reply" onEdit={() => setEditing({ uuid: reply.uuid, body: reply.body })} edit={edit(reply.uuid, (reply.files ?? []).length > 0)}
                removeLabel="Delete reply" onRemove={() => takeBack(reply)}
              />
            ))}
          </ol>
          {error && <div className="error" role="alert">{error}</div>}
          <ThreadComposer
            key={thread.uuid} className="thread-jacket-reply is-reply" currentUser={currentUser} people={people} onSend={send}
            label="Reply" sendLabel="Reply" filesNoun="A reply" mentionLabel={thread.project ? 'Mention a member' : undefined}
          />
        </section>
      </div>
    </div>
  );
}
