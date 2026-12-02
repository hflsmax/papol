import React, { useEffect, useRef, useState } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import { editThread, editThreadReply, getThread, getThreadLinkPreviews, removeThread, removeThreadReply, replyInThread, threadPlacePath } from '../../../shared/api/friends.js';
import appLimits from '../../../shared/appLimits.js';
import { confirmAction } from '../../../shared/confirmAction';
import ActionGlyph from '../../../shared/ui/ActionGlyph.jsx';
import BackLink from '../../../shared/ui/BackLink.jsx';
import Face from '../../../shared/ui/Face.jsx';
import Markdown from '../../../shared/ui/Markdown.jsx';
import MarkdownField from '../../../shared/ui/MarkdownField.jsx';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { useMentions } from '../../../shared/ui/MentionPicker.jsx';
import { ReactionAdd, ReactionChips } from '../../../shared/ui/Reactions.jsx';
import { when } from '../../../shared/ui/Talk.jsx';
import { appPath, backendPath } from '../base';
import { formatAuthors } from '../paperFormat';
import { keep, kept } from '../lastMember';
import { withThread } from '../loungeStore';
import { formatBytes } from '../../../shared/waiting.js';
import Avatar from './Avatar';
import ThreadComposer, { FileGlyph } from './ThreadComposer';

/**
 * A thread's jacket: the one screen a thread has.
 *
 * A thread is found in the Lounge and opened here, as a paper and a board
 * open on theirs: the passage or the picture it started from, the paper
 * and the way back to that place in it (a thread started in the Lounge
 * itself has neither), everything said, and a box to
 * reply in. Free talk: no votes, nothing counted for approval.
 *
 * Whoever sees the thread sets an emoji on it, or on a reply: a reply of
 * a special sort, drawn as a chip under what it is on.
 *
 * What was said is reworded in place by whoever said it: the starter's
 * own words and each reply, with the pencil a dig's post has. What was
 * selected in the paper and what was attached stay as sent.
 *
 * A reply is written as a thread is started (ThreadComposer.jsx): words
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
 * A thread lives in the Lounge alone, so Back always leads there.
 */

const metaOf = (paper) => [formatAuthors(paper.authors), paper.year, paper.journal].filter(Boolean).join(' · ');

// Where something attached is fetched from: the bucket's own address, or
// the service's route for it.
const fetched = (url) => (url.startsWith('/') ? backendPath(url) : url);

// What was attached to the starter's words or to a reply: the pictures shown, each opening
// whole in a tab of its own, and the files by name, to open.
function Attached({ files }) {
  const pictures = files.filter((f) => f.is_picture);
  const others = files.filter((f) => !f.is_picture);
  return (
    <div className="thread-attached">
      {pictures.length > 0 && (
        <ul className={`thread-attached-pictures${pictures.length === 1 ? ' is-one' : ''}`}>
          {pictures.map((f) => (
            <li key={f.uuid}><a href={fetched(f.url)} target="_blank" rel="noopener noreferrer" title={f.name}><img src={fetched(f.url)} alt={f.name} loading="lazy" /></a></li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="thread-attached-files">
          {others.map((f) => (
            <li key={f.uuid}>
              <a href={fetched(f.url)} target="_blank" rel="noopener noreferrer" download={f.name}>
                <FileGlyph />
                <span className="thread-attached-name">{f.name}</span>
                <span className="thread-attached-size">{formatBytes(f.size)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// The links in something said, each as its page describes itself: the
// site and whose it is with a title on one line, its first words on two
// more, and its picture, if it names one, as a thumbnail: a post headed by
// its writer, a video by its title. Set small behind a rule, as an aside
// to the talk. The
// whole card is the link. The picture is one Papol keeps, so opening a
// thread sends the reader's browser nowhere else.
// What a link to Papol itself leads to, as its card says it: Papol says
// these from what it holds (a project's name, who keeps it and how many
// are in it; a paper's title, authors, year and journal).
const OWN_KINDS = { invitation: 'Invitation to a project', paper: 'Paper' };

function LinkCards({ links }) {
  return (
    <ul className="thread-links">
      {links.map((link) => {
        // A link to Papol itself opens here, in this window, on whichever
        // Papol the reader is in; any other opens in a tab of its own.
        const own = OWN_KINDS[link.kind];
        const to = own ? { href: appPath(new URL(link.url).pathname) } : { href: link.url, target: '_blank', rel: 'noopener noreferrer' };
        return (
          <li key={link.url}>
            <a className={`link-card${own ? ' is-own' : ''}`} {...to}>
              <span className="link-card-text">
                <span className="link-card-head">
                  <span className="link-card-site">{[link.site, own ?? (link.author !== link.site && link.author)].filter(Boolean).join(' · ')}</span>
                  <b className="link-card-title">{own ? <PaperTitle title={link.title} /> : link.title}</b>
                </span>
                {link.description && <span className="link-card-description">{link.description}</span>}
              </span>
              {link.picture_url && <span className="link-card-picture"><img src={fetched(link.picture_url)} alt="" loading="lazy" /></span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

// One thing said: who, when, and their words. Its writer rewords it in
// place and can take it back. `edit` is the rewording under way, if this
// is the one being reworded: its words so far, and what Save and Cancel do.
// `react` is its reactions and what setting one does (Reactions.jsx).
function Said({ user, at, mine, words, files = [], links = [], mentions = [], people = [], editLabel, onEdit, removeLabel, onRemove, edit, react }) {
  return (
    <li className={`talk-post${mine ? ' is-mine' : ''}`}>
      <p className="talk-post-head">
        <Face user={user} />
        <b>{mine ? 'You' : user.display_name}</b>
        <time dateTime={at}>{when(at, { time: true })}</time>
        {!edit && (react || (mine && (onEdit || onRemove))) && (
          <span className="talk-post-actions" role="group" aria-label={onRemove ? 'Reply actions' : 'Thread actions'}>
            {react && <ReactionAdd {...react} />}
            {mine && onEdit && (
              <button type="button" aria-label={editLabel} title={editLabel} onClick={onEdit}>
                <ActionGlyph name="edit" />
              </button>
            )}
            {mine && onRemove && (
              <button type="button" className="is-danger" aria-label={removeLabel} title={removeLabel} onClick={onRemove}>
                <ActionGlyph name="trash" />
              </button>
            )}
          </span>
        )}
      </p>
      {edit ? <Rewording edit={edit} label={editLabel} people={people} mentions={mentions} />
        : words && <Markdown className="talk-post-body" text={words} mentions={mentions} shortLinks={links.map((link) => link.url)} />}
      {!edit && links.length > 0 && <LinkCards links={links} />}
      {files.length > 0 && <Attached files={files} />}
      {react && <ReactionChips {...react} />}
    </li>
  );
}

// Words being reworded, in the box they are reworded in. Whoever they
// name stays named while the name is there, and a friend is added with "@".
function Rewording({ edit, label, people, mentions }) {
  const field = useRef(null);
  const naming = useMentions(field, people, mentions);
  return (
    <form className="talk-post-edit" onSubmit={(event) => { event.preventDefault(); edit.save(naming.mentioned(edit.body)); }}>
      <MarkdownField
        ref={field} rows={Math.min(14, Math.max(3, Math.ceil(edit.body.length / 110) + edit.body.split('\n').length))} value={edit.body}
        maxLength={appLimits.text.thread_words} aria-label={label} autoFocus mentionNames={naming.names}
        onChange={(event) => { edit.change(event.target.value); naming.look(); }} onKeyUp={naming.look} onClick={naming.look}
        onKeyDown={(event) => {
          if (naming.keyDown(event)) return;
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); edit.save(naming.mentioned(edit.body)); }
          if (event.key === 'Escape') { event.stopPropagation(); edit.cancel(); }
        }}
      />
      {naming.list}
      <span className="talk-post-edit-foot">
        <button type="button" className="project-quiet" onClick={edit.cancel}>Cancel</button>
        <button type="submit" className="primary" disabled={!edit.ready}>Save</button>
      </span>
    </form>
  );
}

// The Lounge as last read, kept in step with what was done here, so
// stepping back shows the thread as it now stands, or gone.
function tellLounge(uuid, next) {
  const room = kept('room');
  if (room?.rows) keep('room', { ...room, rows: withThread(room.rows, uuid, next) });
}

export default function ThreadJacket({
  threadUuid, currentUser, onBack, backHref, backLabel = 'Lounge', hideBack = false, onRemoved,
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
  if (!thread) return <div className="loading"><Working label="Loading thread…" /></div>;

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
  // The friends of the reader's who see this thread: whom they can name here.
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
  // A thread's own reactions go under its starter's words; a passage or
  // a clip sent with no words wears them itself.
  const worded = Boolean(thread.words || attached.length > 0 || editingWords);
  const takeBack = async (reply) => {
    if (!(await confirmAction('Delete this reply?', { confirmLabel: 'Delete', destructive: true }))) return;
    act(async () => changed(await removeThreadReply(reply.uuid)));
  };

  return (
    <div className="board-jacket thread-jacket">
      {back}
      <div className="panel">
        <div className="detail-title-row thread-jacket-title-row">
            <h2 className="kicker thread-jacket-kind">Thread</h2>
            {thread.is_mine && (
              <div className="detail-toggle">
                {/* Words there already are reworded where they stand. */}
                {!thread.words && attached.length === 0 && !editingWords && (
                  <button
                    type="button" className="icon-button" onClick={() => setEditing({ uuid: thread.uuid, body: '' })} disabled={busy}
                    title="Add words of your own" aria-label="Add words of your own"
                  >
                    <ActionGlyph name="edit" />
                  </button>
                )}
                <button
                  type="button" className="icon-button danger-icon" onClick={remove} disabled={busy}
                  title={replies ? 'Remove this thread, and its replies with it' : 'Remove this thread'} aria-label="Remove this thread"
                >
                  <ActionGlyph name="trash" />
                </button>
              </div>
            )}
        </div>

        {from && (
          <figure className="thread-jacket-from">
            {thread.excerpt && <blockquote>{thread.excerpt}</blockquote>}
            {picture && <img src={picture} alt={`A clip from page ${thread.page}`} />}
          </figure>
        )}
        {from && !worded && <ReactionChips {...onThread} withAdd className="thread-jacket-reactions" />}

        {/* The starter's words say who and when on their own first line. */}
        {from && !worded && (
          <p className="board-jacket-facts thread-jacket-facts" aria-label="About this thread">
            <a className="board-jacket-owner" href={appPath(`/u/${thread.user.uuid}`)}>
              <Avatar user={thread.user} className="mini-avatar" />
              {thread.is_mine ? 'You' : thread.user.display_name}
            </a>
            <time dateTime={thread.created_at}>{when(thread.created_at, { time: true })}</time>
            {/* Replies there are, are counted over them. */}
            {replies === 0 && <span>No replies yet</span>}
          </p>
        )}

        {paper && (
          <p className="thread-jacket-paper">
            <span className="thread-jacket-paper-title"><PaperTitle title={paper.title} />, page {thread.page}</span>
            {metaOf(paper) && <span className="thread-jacket-paper-meta">{metaOf(paper)}</span>}
          </p>
        )}

        {place && paper && (
          <div className="paper-actions">
            <a className="button primary" href={place}>Open in the paper</a>
          </div>
        )}

        <section className={`board-jacket-section thread-jacket-said${from ? '' : ' is-all'}`} aria-label="What was said">
          {/* The starter's words are the thread's subject: set apart from
              the replies, which are counted on a line of their own. */}
          {worded && (
            <ol className="talk-posts thread-jacket-opening">
              <Said
                react={onThread}
                user={thread.user} at={thread.created_at} mine={thread.is_mine} words={thread.words} files={attached} links={links[thread.uuid]} mentions={thread.mentions} people={people}
                editLabel={thread.words ? 'Edit your words' : 'Add words of your own'} onEdit={() => setEditing({ uuid: thread.uuid, body: thread.words ?? '' })} edit={editingWords}
              />
            </ol>
          )}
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
            key={thread.uuid} className="thread-jacket-reply" currentUser={currentUser} people={people} onSend={send}
            label="Reply" sendLabel="Reply" filesNoun="A reply"
          />
        </section>
      </div>
    </div>
  );
}
