import React, { useEffect, useRef, useState } from 'react';
import appLimits from '../appLimits.js';
import { appPath } from '../appUrls.js';
import { formatBytes } from '../waiting.js';
import ActionGlyph from './ActionGlyph.jsx';
import { editOnDoubleClick } from './editOnDoubleClick.js';
import Face from './Face.jsx';
import { formatKey, FormatToggle, FormatTools, MentionTool } from './FormatTools.jsx';
import Markdown from './Markdown.jsx';
import MarkdownField from './MarkdownField.jsx';
import { useDigTags } from './DigTagPicker.jsx';
import { useMentions } from './MentionPicker.jsx';
import PaperTitle from './PaperTitle.jsx';
import { ReactionAdd, ReactionChips } from './Reactions.jsx';
import { AttachedDraft, AttachTools, fetched, FileGlyph, useAttaching } from './Attaching.jsx';
import { when } from './when.js';
import { darkShown } from '../theme.js';
import { Video } from './Video.jsx';

/**
 * One thing said, wherever talk is read: a thread's own words and each
 * reply under it (frontend ThreadJacket.jsx), a dig's own words and each
 * post in it (Talk.jsx). One row, so a post in a dig reads as a reply in a
 * thread does: who and when, the words with whoever they name, the links
 * in them as cards, and the pictures and files they carry.
 */

// What was attached to the starter's words or to a reply: the pictures shown, each opening
// whole in a tab of its own, the videos played here, and the files by name, to open.
function Attached({ files }) {
  // A video this browser cannot play is a file to open, as it would be were it no video.
  const [unplayed, setUnplayed] = useState(() => new Set());
  const shown = (f) => f.is_picture || (f.is_video && !unplayed.has(f.uuid));
  const pictures = files.filter(shown);
  const others = files.filter((f) => !shown(f));
  return (
    <div className="thread-attached">
      {pictures.length > 0 && (
        <ul className={`thread-attached-pictures${pictures.length === 1 ? ' is-one' : ''}`}>
          {pictures.map((f) => (
            f.is_video
              // The first frame stands as the still: Safari draws none until a time is asked for.
              ? <li key={f.uuid}><Video src={`${fetched(f.url)}#t=0.001`} aria-label={f.name} title={f.name} controls preload="metadata" playsInline onError={() => setUnplayed((now) => new Set(now).add(f.uuid))} /></li>
              : <li key={f.uuid}><a href={fetched(f.url)} target="_blank" rel="noopener noreferrer" title={f.name}><img src={fetched(f.url)} alt={f.name} loading="lazy" /></a></li>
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

// The links in something said in a thread, each as its page describes itself: the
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

// A post on X, whole, as Papol draws one from what its Worker read of
// it (cloudflare/src/linkPreview.ts: readPost): who wrote it and when, which is the link to it;
// every word of it; what it carries, each photo opening whole in a tab of
// its own, a video played here, a GIF playing as it does there; and the
// post it quotes, set behind a rule of its own. A video too long for
// Papol to keep is its still, leading to the post.
function PostCard({ link }) {
  const { posted_at: at, media, quoted } = link.post;
  const out = { href: link.url, target: '_blank', rel: 'noopener noreferrer' };
  const shape = (each) => (media.length === 1 && each.width && each.height ? { aspectRatio: `${each.width} / ${each.height}` } : undefined);
  return (
    <div className="link-card is-post">
      <span className="link-card-text">
        <a className="link-card-head" {...out}>
          <span className="link-card-site">{link.site}</span>
          <b className="link-card-title">{link.title}</b>
          <time className="link-card-when" dateTime={at}>{when(at, { time: false })}</time>
        </a>
        {link.description && <span className="link-card-description">{link.description}</span>}
        {media.length > 0 && (
          <span className={`link-card-media${media.length === 1 ? ' is-one' : ''}`}>
            {media.map((each) => {
              const still = fetched(each.picture_url);
              if (each.video_url && each.kind === 'gif') return <Video key={still} src={fetched(each.video_url)} poster={still} style={shape(each)} aria-label={each.alt ?? undefined} autoPlay loop muted playsInline />;
              if (each.video_url) return <Video key={still} src={fetched(each.video_url)} poster={still} style={shape(each)} aria-label={each.alt ?? undefined} controls preload="none" playsInline />;
              const photo = each.kind === 'photo';
              return (
                <a key={still} className={photo ? undefined : 'is-video'} {...(photo ? { ...out, href: still } : out)} aria-label={photo ? undefined : 'Play on X'}>
                  <img src={still} alt={each.alt ?? ''} style={shape(each)} loading="lazy" />
                </a>
              );
            })}
          </span>
        )}
        {quoted && (
          <span className="link-card-quoted">
            <b className="link-card-title">{quoted.author}</b>
            {quoted.words && <span className="link-card-description">{quoted.words}</span>}
          </span>
        )}
      </span>
    </div>
  );
}

// A post on X, whole, as X itself draws one, where Papol's Worker was given
// nothing of it to draw: its own embedded post, in a frame from X. The frame says how
// tall its post is, and is made that tall. Until it does, and for a
// reader whose browser keeps X out, the post's short card stands.
// A link as last read (`awaited`) keeps to its short card until it is asked
// for again, since the answer may bring the post whole.
const X_POST = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status(?:es)?\/(\d{1,25})(?:[/?#]|$)/i;
const X_FRAMES = 'https://platform.twitter.com';
export const xPost = (link) => (link.site === 'X' && !link.post && !link.awaited ? link.url.match(X_POST)?.[1] ?? null : null);

function PostFrame({ id, title, height, setHeight }) {
  const frame = useRef(null);
  useEffect(() => {
    const told = (event) => {
      if (event.origin !== X_FRAMES || event.source !== frame.current?.contentWindow) return;
      let said = event.data;
      try { if (typeof said === 'string') said = JSON.parse(said); } catch { return; }
      const asked = said?.['twttr.embed'];
      const tall = asked?.method === 'twttr.private.resize' ? Number(asked.params?.[0]?.height) : NaN;
      if (tall > 0) setHeight(Math.ceil(tall));
    };
    window.addEventListener('message', told);
    return () => window.removeEventListener('message', told);
  }, [setHeight]);
  return (
    <iframe
      ref={frame} className="link-card-frame" title={title} style={{ height: height || 240 }} scrolling="no" allowFullScreen tabIndex={height ? undefined : -1}
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer"
      src={`${X_FRAMES}/embed/Tweet.html?dnt=true&lang=en&theme=${darkShown() ? 'dark' : 'light'}&id=${id}`}
    />
  );
}

function LinkCard({ link }) {
  // A link to Papol itself opens here, in this window, on whichever
  // Papol the reader is in; any other opens in a tab of its own.
  const own = OWN_KINDS[link.kind];
  const to = own ? { href: appPath(new URL(link.url).pathname) } : { href: link.url, target: '_blank', rel: 'noopener noreferrer' };
  const post = xPost(link);
  if (link.post) return <PostCard link={link} />;
  // How tall X says the post is, once its frame has drawn it.
  const [tall, setTall] = useState(0);
  return (
    <>
      {post && <div className={`link-post${tall ? '' : ' is-waiting'}`} aria-hidden={tall ? undefined : true}><PostFrame id={post} title={`Post on X by ${link.title}`} height={tall} setHeight={setTall} /></div>}
      {!tall && <a className={`link-card${own ? ' is-own' : ''}`} {...to}>
        <span className="link-card-text">
          <span className="link-card-head">
            <span className="link-card-site">{[link.site, own ?? (link.author !== link.site && link.author)].filter(Boolean).join(' · ')}</span>
            <b className="link-card-title">{own ? <PaperTitle title={link.title} /> : link.title}</b>
          </span>
          {link.description && <span className="link-card-description">{link.description}</span>}
        </span>
        {link.picture_url && <span className="link-card-picture"><img src={fetched(link.picture_url)} alt="" loading="lazy" /></span>}
      </a>}
    </>
  );
}

function LinkCards({ links }) {
  return (
    <ul className="thread-links">
      {links.map((link) => <li key={link.url}><LinkCard link={link} /></li>)}
    </ul>
  );
}

// One thing said: who, when, and their words. Its writer rewords it in
// place, from the pencil or by double-clicking the words, and can take it
// back. `edit` is the rewording under way, if this
// is the one being reworded: its words so far, and what Save and Cancel do.
// `edit.files` is what the words carry, to be added to and taken from in
// the same box, as where they were first written; Save is then told how
// that now stands, if it changed, and `edit.ready` may be asked with how
// many are attached. Where the words are a dig's own, `edit.attached` is
// a ref kept to how that stands, for whoever saves. With `edit.bar` the
// box has the bar a thread is started with (ThreadComposer.jsx): the
// buttons that format, "@" under `edit.mentionLabel`, pictures and files.
// `react` is its reactions and what setting one does (Reactions.jsx).
// `onReply` opens the box that answers it, from its bubble, Reply. All that
// is done to what was said stands together (emoji, Reply, Edit, Delete),
// after the date on its top line, so it takes no line of its own and is
// in the same place on everything said.
// `lead` is what a thread started from, drawn under its starter's name.
// `id` names it on the page, for a link that leads to it.
// `isNew` marks it as not yet read. With `dateOnly` its line names the day
// and shows the time on resting there. `afterTime` is drawn on that line
// after the date (what a dig is on), `actionsLabel` names its buttons, and
// `limit` is how long its words can be made. With `tagged` the words are a
// dig's own, read by their writer: a "#word" in them is their tag, tinted,
// leading to their digs that carry it, and offered while they reword.
export function Said({
  user, at, mine, words, files = [], links = [], mentions = [], people = [], editLabel, onEdit, removeLabel, onRemove, edit, react, onReply = null,
  id = undefined, lead = null, tagged = false, isNew = false, dateOnly = false, afterTime = null, actionsLabel = onRemove ? 'Reply actions' : 'Thread actions', limit = appLimits.text.thread_words,
}) {
  // Everything done to what was said, in one place: the button
  // that offers the emoji, Reply, and its writer's Edit and Delete. Always
  // shown on the last thing said in a dig and on the reader's own; on the
  // rest, under the pointer.
  const actions = !edit && (react || onReply || (mine && (onEdit || onRemove))) ? (
    <span className={`talk-post-actions${onReply || mine ? ' is-shown' : ''}`} role="group" aria-label={actionsLabel}>
      {react && <ReactionAdd {...react} />}
      {onReply && (
        <button type="button" className="talk-post-reply" aria-label="Reply" title="Reply" onClick={onReply}><ActionGlyph name="reply" /></button>
      )}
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
  ) : null;
  return (
    <li id={id} className={`talk-post${mine ? ' is-mine' : ''}${isNew ? ' is-new' : ''}`}>
      <p className="talk-post-head">
        <Face user={user} />
        <b>{mine ? 'You' : user.display_name}</b>
        <time dateTime={at} title={dateOnly ? when(at, { time: true }) : undefined}>{when(at, { time: !dateOnly })}</time>
        {afterTime}
        {isNew && <span className="visually-hidden">New</span>}
        {actions}
      </p>
      {lead}
      {edit ? <Rewording edit={edit} label={editLabel} people={people} mentions={mentions} limit={limit} tagged={tagged} me={mine ? user?.uuid : null} />
        : words && <Markdown className="talk-post-body" text={words} mentions={mentions} shortLinks={links.map((link) => link.url)} tagHref={tagged ? digsTagPath : null} {...editOnDoubleClick(mine && onEdit)} />}
      {!edit && links.length > 0 && <LinkCards links={links} />}
      {files.length > 0 && !edit?.files && <Attached files={files} />}
      {react && <ReactionChips {...react} />}
    </li>
  );
}

// Where a tag in the writer's own dig leads: their digs that carry it.
const digsTagPath = (key) => appPath(`/digs?tag=${encodeURIComponent(key)}`);

// Words being reworded, in the box they are reworded in. Whoever they
// name stays named while the name is there, and a friend is added with "@",
// or a paper of the writer's.
function Rewording({ edit, label, people, mentions, limit, tagged, me }) {
  const field = useRef(null);
  const naming = useMentions(field, people, mentions, { me });
  // A dig's own words reworded by their writer: "#" offers their tags.
  const offered = useDigTags(field, tagged);
  const tagging = tagged ? offered : null;
  const look = () => { naming.look(); tagging?.look(); };
  // What the words carry, where they are a dig's own (`edit.files`): the
  // box shows it in place of the row, adds to it and takes from it.
  const carrying = Boolean(edit.files);
  const attaching = useAttaching({ noun: edit.noun ?? 'A dig', setError: edit.fail, held: edit.files ?? [], onPicked: () => field.current?.focus() });
  useEffect(() => {
    if (!edit.attached) return undefined;
    edit.attached.current = attaching;
    return () => { edit.attached.current = null; };
  });
  const ready = (typeof edit.ready === 'function' ? edit.ready(attaching.files.length) : edit.ready) && !attaching.storing && !attaching.failed;
  const save = () => { if (ready) edit.save(naming.mentioned(edit.body), carrying && attaching.changed ? attaching.sent() : undefined); };
  // The buttons that format are folded away until asked for.
  const [formatting, setFormatting] = useState(false);
  return (
    <form
      className={`talk-post-edit${attaching.over ? ' is-over' : ''}`} {...(carrying ? attaching.drop : {})}
      onSubmit={(event) => { event.preventDefault(); save(); }}
    >
      <MarkdownField
        ref={field} rows={Math.min(14, Math.max(3, Math.ceil(edit.body.length / 110) + edit.body.split('\n').length))} value={edit.body}
        maxLength={limit} aria-label={label} autoFocus mentionNames={naming.names} tags={Boolean(tagging)}
        onChange={(event) => { edit.change(event.target.value); look(); }} onKeyUp={look} onClick={look} onPaste={carrying ? attaching.pasted : undefined}
        onKeyDown={(event) => {
          if (naming.keyDown(event) || tagging?.keyDown(event) || formatKey(event, field)) return;
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); save(); }
          if (event.key === 'Escape') { event.stopPropagation(); edit.cancel(); }
        }}
      />
      {naming.list}
      {tagging?.list}
      {carrying && <AttachedDraft attaching={attaching} />}
      {/* Pressing a button must not take the caret out of the box. */}
      {!edit.bar && formatting && (
        <span className="talk-post-edit-tools" role="toolbar" aria-label="Formatting" onMouseDown={(event) => event.preventDefault()}>
          <FormatTools field={field} />
        </span>
      )}
      <span className="talk-post-edit-foot">
        {edit.bar ? (
          <span className="talk-post-edit-tools is-bar" role="toolbar" aria-label="Formatting" onMouseDown={(event) => event.preventDefault()}>
            <FormatTools field={field} />
            <MentionTool field={field} label={edit.mentionLabel ?? 'Mention a friend or a paper'} look={look} />
            {carrying && <AttachTools attaching={attaching} gap />}
          </span>
        ) : (
          <span className="talk-post-edit-tools" onMouseDown={(event) => event.preventDefault()}>
            <FormatToggle on={formatting} onToggle={() => { setFormatting(!formatting); field.current?.focus(); }} />
            {carrying && <MentionTool field={field} label="Mention a paper" look={look} />}
            {carrying && <AttachTools attaching={attaching} filesOnly />}
          </span>
        )}
        <button type="button" className="project-quiet" onClick={edit.cancel}>Cancel</button>
        <button type="submit" className="primary" disabled={!ready} title={attaching.storing ? 'Uploading…' : undefined}>Save</button>
      </span>
    </form>
  );
}
