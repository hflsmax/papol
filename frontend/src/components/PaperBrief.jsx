import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ActionGlyph from '../../../shared/ui/ActionGlyph.jsx';
import { DigThread } from '../../../shared/ui/Talk.jsx';
import Avatar from './Avatar';
import HintPop from './HintPop';
import DigShown from './DigShown.jsx';
import { confirmAction } from '../../../shared/confirmAction';
import { annotationViewerPath, digsOnPaper, removePaperFromProject } from '../../../shared/api/projects.js';
import { addToNook } from '../../../shared/api/papers.js';
import { appPath } from '../base';
import { paperName } from '../../../shared/paperName.js';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import RowGlyph from './RowGlyph';

// The year only when it is not this one.
function day(iso) {
  const date = new Date(iso);
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(thisYear ? {} : { year: 'numeric' }) });
}

// Said on a dig about the paper itself where digs at places in it stand
// below, as the paper's jacket says it.
const WHOLE_PAPER = <span className="friend-dig-focus"><span className="friend-dig-focus-what">on the whole paper</span></span>;

// The ways into a paper from a project: read it with the project on, keep
// it in my nook or go to my copy, take it out, and who added it. A brief
// draws them under its heading; in the project's lounge they stand on the
// paper's own row once it is unfolded (`inLounge`, ProjectLounge.jsx),
// as they do in the project's Library, whose Added column already says who
// added it (`added` false),
// where what went wrong is said in a note hung from them.
// With no `project` they are the ways into a friend's paper, on its row
// unfolded in the Lounge (Room.jsx): read it as my own, and my nook.
export function PaperWays({ project, paper, currentUser, inLounge = false, added = true, className = '', onChanged, onRead, onNotice }) {
  const [refused, setRefused] = useState(null);
  const say = onNotice ?? setRefused;
  const act = async (work) => {
    say(null);
    try {
      await work();
      await onChanged();
      return true;
    } catch (err) {
      say(err.message);
      return false;
    }
  };
  const isMe = (user) => user.uuid === currentUser?.uuid;
  // Taking a paper out is done in the Papers tab, not on its row in the lounge.
  const canTakeOut = Boolean(project) && !inLounge && (project.is_keeper || isMe(paper.added_by));
  // The paper opens with this project on: every member's marks on it.
  const viewer = appPath(project ? annotationViewerPath(project.uuid, paper.sha256) : `/viewer/?pdf=${paper.sha256}`);
  const takeOut = async () => {
    const ok = await confirmAction(`Take this paper out of ${project.name}? Its digs stay in the project.`, { confirmLabel: 'Take out', destructive: true });
    if (ok) await act(() => removePaperFromProject(project.uuid, paper.sha256));
  };
  return (
    <div className={`paper-brief-actions${className ? ` ${className}` : ''}`}>
      <a className="button primary" href={viewer} data-document onClick={opens(onRead, viewer)}>
        <span className="cap-text">Read</span>
      </a>
      {/* One I keep leads to my own copy, where its shelf, tags and
          fondness are; one I do not is mine to add. */}
      {paper.in_my_nook ? (
        <a className="button" href={appPath(`/paper/${paperName(paper.sha256)}`)}><span className="cap-text">Show in my nook</span></a>
      ) : (
        <span className="hint-anchor">
          <button type="button" onClick={() => act(() => addToNook(paper.sha256))}><ActionGlyph name="add" /><span className="cap-text">Add to my nook</span></button>
          {!onNotice && refused && <HintPop text={refused} onClose={() => setRefused(null)} />}
        </span>
      )}
      {canTakeOut && (
        <span className="hint-anchor">
          <button type="button" className="paper-brief-take-out" aria-label={`Take out of ${project.name}`} title="Take out of the project" onClick={takeOut}></button>
          {!onNotice && refused && paper.in_my_nook && <HintPop text={refused} onClose={() => setRefused(null)} />}
        </span>
      )}
      {added && paper.added_by && (
        <span className="project-paper-added">Added by {isMe(paper.added_by) ? 'you' : paper.added_by.display_name} · {day(paper.added_at)}</span>
      )}
    </div>
  );
}

// Taking a paper out of a project, as a glyph among its row's own in the
// project's Library once the row is unfolded: the bin, for the keeper and
// for whoever added the paper.
export function PaperTakeOut({ project, paper, currentUser, onChanged }) {
  const [refused, setRefused] = useState(null);
  if (!project.is_keeper && paper.added_by?.uuid !== currentUser?.uuid) return null;
  const takeOut = async () => {
    setRefused(null);
    const ok = await confirmAction(`Take this paper out of ${project.name}? Its digs stay in the project.`, { confirmLabel: 'Take out', destructive: true });
    if (!ok) return;
    try {
      await removePaperFromProject(project.uuid, paper.sha256);
      await onChanged();
    } catch (err) {
      setRefused(err.message);
    }
  };
  return (
    <span className="hint-anchor">
      <button type="button" className="row-tool is-take-out" aria-label={`Take out of ${project.name}`} title="Take out of the project" onClick={takeOut}><RowGlyph name="remove" /></button>
      {refused && <HintPop text={refused} onClose={() => setRefused(null)} />}
    </span>
  );
}

// A link into the paper opens it here, as Read does.
const opens = (onRead, href) => (e) => {
  if (!onRead || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  onRead(href);
};

// A paper's brief: the paper as one project sees it, shown in the Papers
// tab beside the list (or under its row on a narrow window). Where the
// Library's jacket says what the paper is, the brief says what this group
// makes of it: its digs, one per member who wrote about it, each on its
// own, with yours, or the line to write it, first.
export default function PaperBrief({ project, paper, currentUser, unread = {}, onChanged, onRead }) {
  const subject = `paper:${paper.sha256}`;
  // Every dig shown here, whole, read in one go for all its cards: null
  // while on its way, and false where it could not be read, when each card
  // asks for its own. Only the latest asking is taken, so an answer that
  // set out before a change does not land over it.
  const [read, setRead] = useState(null);
  const [written, setWritten] = useState(null);
  const asking = useRef(0);
  const loadDigs = useCallback(() => {
    const mine = asking.current += 1;
    return digsOnPaper(project.uuid, paper.sha256)
      .then((found) => { if (asking.current === mine) setRead(found); })
      .catch(() => { if (asking.current === mine) setRead((last) => last ?? false); });
  }, [project.uuid, paper.sha256]);
  useEffect(() => { setRead(null); setWritten(null); loadDigs(); }, [loadDigs]);
  // What each card is handed: its dig, and the digs on the same thing.
  const given = useMemo(() => {
    if (!read) return { of: () => (read === false ? undefined : null), none: read === false ? undefined : null };
    const on = (key) => read.filter((d) => d.subject.key === key).map((d) => ({ uuid: d.uuid, owner: d.owner, is_mine: d.is_mine, post_count: d.posts.length }));
    const each = new Map(read.map((d) => [d.uuid, { digs: on(d.subject.key), discussion: d }]));
    return { of: (uuid) => each.get(uuid) ?? null, none: { digs: on(subject), discussion: null } };
  }, [read, subject]);
  // The digs on the paper itself, as the project lists them, and the one
  // the reader has just written, until the project lists it too.
  const listed = (project.digs ?? []).filter((d) => d.subject?.key === subject);
  const digs = written && !listed.some((d) => d.uuid === written.uuid) ? [...listed, written] : listed;


  // The digs made inside the paper, on its anchors, ink and clips, in
  // reading order: page by page, top to bottom.
  const inside = (project.digs ?? [])
    .filter((d) => d.subject?.kind === 'annotation' && d.subject.paper_sha256 === paper.sha256)
    .sort((a, b) => (a.subject.page ?? 0) - (b.subject.page ?? 0) || (a.subject.down ?? 0) - (b.subject.down ?? 0));
  // A dig the project has come to list since the digs were read (another
  // member's, written meanwhile) has them read again, for its card.
  const shown = [...digs, ...inside].map((d) => d.uuid).sort().join(',');
  useEffect(() => {
    if (read && shown.split(',').some((uuid) => uuid && !read.some((d) => d.uuid === uuid))) loadDigs();
  }, [shown]);
  const open = (href) => opens(onRead, href);
  // A dig you have just written takes its sheet at once, in the same card,
  // before the list comes back.
  const changed = (next) => {
    if (next?.is_mine && next.subject?.key === subject) setWritten(next);
    if (!next) setWritten(null);
    loadDigs();
    onChanged().catch(() => {});
  };
  const mine = digs.find((d) => d.is_mine);
  return (
    <article className="paper-brief" aria-label="Brief">

      {read !== null && (
        <section className="paper-brief-digs" aria-label="Digs">
          {/* Yours first, or the line to write it, then the others', as
              the Digs tab lists them. Yours is one card from the
              line to the dig it becomes, so sending it moves nothing. */}
          {currentUser && (
            <div className={`paper-brief-dig${mine ? '' : ' is-yours'}`} key="yours">
              <DigThread
                unread={mine ? unread[mine.uuid] ?? 0 : 0} seekUnread={() => false} dig={mine?.uuid ?? 'mine'}
                projectUuid={project.uuid} subject={subject} label={paper.title} currentUser={currentUser}
                about={inside.length > 0 ? WHOLE_PAPER : null}
                given={mine ? given.of(mine.uuid) : given.none}
                onChanged={changed}
              />
            </div>
          )}
          {digs.filter((d) => !d.is_mine).map((d) => (
            <div className="paper-brief-dig" key={d.uuid}>
              <DigThread
                unread={unread[d.uuid] ?? 0} seekUnread={() => false} dig={d.uuid}
                projectUuid={project.uuid} subject={subject} label={paper.title} currentUser={currentUser}
                about={inside.length > 0 ? WHOLE_PAPER : null}
                given={given.of(d.uuid)}
                onChanged={changed}
              />
            </div>
          ))}
        </section>
      )}

      {inside.length > 0 && (
        <section className="paper-brief-inside" aria-label="Digs inside the paper">
          {/* Each says its place in the paper on its first line, after who
              and when, as a dig does on the paper's jacket; the place opens
              the paper there with this dig open beside it. */}
          {inside.map((d) => {
            const place = appPath(annotationViewerPath(project.uuid, paper.sha256, { annotation: d.subject.annotation_uuid, dig: d.uuid }));
            return (
              <div className="paper-brief-dig" key={d.uuid}>
                <DigThread
                  unread={unread[d.uuid] ?? 0} seekUnread={() => false} dig={d.uuid}
                  projectUuid={project.uuid} subject={d.subject.key} label={d.subject.label} currentUser={currentUser}
                  about={(
                    <span className={`friend-dig-focus${d.subject.page ? ' is-page' : ''}`}>
                      <a className="friend-dig-focus-on" href={place} data-document onClick={open(place)}>{d.subject.page ? `on page ${d.subject.page}` : <PaperTitle title={d.subject.label} />}</a>
                    </span>
                  )}
                  lead={d.subject.shows && <DigShown paper={paper} shows={d.subject.shows} href={place} onOpen={open(place)} />}
                  given={given.of(d.uuid)}
                  onChanged={changed}
                />
              </div>
            );
          })}
        </section>
      )}
    </article>
  );
}
