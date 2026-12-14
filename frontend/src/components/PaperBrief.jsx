import React, { useCallback, useEffect, useState } from 'react';
import ActionGlyph from '../../../shared/ui/ActionGlyph.jsx';
import { DigThread } from '../../../shared/ui/Talk.jsx';
import Avatar from './Avatar';
import DigShown from './DigShown.jsx';
import { confirmAction } from '../../../shared/confirmAction';
import { annotationViewerPath, findDigs, removePaperFromProject } from '../../../shared/api/projects.js';
import { addToNook } from '../../../shared/api/papers.js';
import { appPath } from '../base';
import { paperName } from '../../../shared/paperName.js';
import { formatAuthors } from '../paperFormat.js';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';

// The year only when it is not this one.
function day(iso) {
  const date = new Date(iso);
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(thisYear ? {} : { year: 'numeric' }) });
}

// Said on a dig about the paper itself where digs at places in it stand
// below, as the paper's jacket says it.
const WHOLE_PAPER = <span className="friend-dig-focus"><span className="friend-dig-focus-what">on the whole paper</span></span>;

// A paper's brief: the paper as one project sees it, shown in the Papers
// tab beside the list (or under its row on a narrow window). Where the
// Library's jacket says what the paper is, the brief says what this group
// makes of it: its digs, one per member who wrote about it, each on its
// own, with yours, or the line to write it, first.
// Where its digs are already listed (under the paper's row in the lounge),
// the brief is `plain`: what the paper is and the ways in, without them.
export default function PaperBrief({ project, paper, currentUser, unread = {}, underRow = false, plain = false, inLounge = false, onChanged, onRead }) {
  const [notice, setNotice] = useState(null);
  const [digs, setDigs] = useState(null);
  const subject = `paper:${paper.sha256}`;

  const loadDigs = useCallback(() => findDigs(project.uuid, subject)
    .then((found) => setDigs(found.digs ?? []))
    .catch((err) => setNotice(err.message)), [project.uuid, subject]);
  useEffect(() => { setDigs(null); if (!plain) loadDigs(); }, [loadDigs, plain]);

  const act = async (work) => {
    setNotice(null);
    try {
      await work();
      await onChanged();
      return true;
    } catch (err) {
      setNotice(err.message);
      return false;
    }
  };

  const isMe = (user) => user.uuid === currentUser?.uuid;
  // Taking a paper out is done in the Papers tab, not under its row in the lounge.
  const canTakeOut = !inLounge && (project.is_keeper || isMe(paper.added_by));
  // The paper opens with this project on: every member's marks on it.
  const viewer = appPath(annotationViewerPath(project.uuid, paper.sha256));
  const where = [paper.journal, paper.year].filter(Boolean).join(' · ');

  // The digs made inside the paper, on its anchors, ink and clips, in
  // reading order: page by page, top to bottom.
  const inside = (project.digs ?? [])
    .filter((d) => d.subject?.kind === 'annotation' && d.subject.paper_sha256 === paper.sha256)
    .sort((a, b) => (a.subject.page ?? 0) - (b.subject.page ?? 0) || (a.subject.down ?? 0) - (b.subject.down ?? 0));
  // A link into the paper opens it here, as Read does.
  const open = (href) => (e) => {
    if (!onRead || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onRead(href);
  };
  // A dig you have just written takes its sheet at once, in the same card,
  // before the list comes back.
  const changed = (next) => {
    if (next?.is_mine) setDigs((all) => (all?.some((d) => d.uuid === next.uuid) ? all : [...(all ?? []), next]));
    loadDigs();
    onChanged().catch(() => {});
  };
  const mine = digs?.find((d) => d.is_mine);
  const takeOut = async () => {
    const ok = await confirmAction(`Take this paper out of ${project.name}? Its digs stay in the project.`, { confirmLabel: 'Take out', destructive: true });
    if (ok) await act(() => removePaperFromProject(project.uuid, paper.sha256));
  };

  return (
    <article className="paper-brief" aria-label="Brief">
      <header className="paper-brief-head">
        {/* Under its row, the row already names the paper and its authors. */}
        {!underRow && <h3 className="paper-brief-title"><PaperTitle title={paper.title} /></h3>}
        {(!underRow || where) && (
          <p className="paper-brief-cite">
            {!underRow && <span className="paper-brief-authors">{formatAuthors(paper.authors)}</span>}
            {where && <span>{where}</span>}
          </p>
        )}
        <div className="paper-brief-actions">
          <a className="button primary" href={viewer} data-document onClick={open(viewer)}>
            <span className="cap-text">Read</span>
          </a>
          {/* One I keep leads to my own copy, where its shelf, tags and
              fondness are; one I do not is mine to add. */}
          {paper.in_my_nook ? (
            <a className="button" href={appPath(`/paper/${paperName(paper.sha256)}`)}><span className="cap-text">Show in my nook</span></a>
          ) : (
            <button type="button" onClick={() => act(() => addToNook(paper.sha256))}><ActionGlyph name="add" /><span className="cap-text">Add to my nook</span></button>
          )}
          {canTakeOut && <button type="button" className="paper-brief-take-out" aria-label={`Take out of ${project.name}`} title="Take out of the project" onClick={takeOut}></button>}
          {paper.added_by && (
            <span className="project-paper-added">Added by {isMe(paper.added_by) ? 'you' : paper.added_by.display_name} · {day(paper.added_at)}</span>
          )}
        </div>
      </header>
      {notice && <div className="error" role="alert">{notice}</div>}

      {!plain && digs && (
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
                onChanged={changed}
              />
            </div>
          ))}
        </section>
      )}

      {!plain && inside.length > 0 && (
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
