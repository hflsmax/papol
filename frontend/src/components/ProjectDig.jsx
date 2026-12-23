import React from 'react';
import { DigThread } from '../../../shared/ui/Talk.jsx';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { annotationViewerPath } from '../../../shared/api/projects.js';
import { appPath } from '../base';
import DigShown from './DigShown.jsx';

// A dig at a place in a paper says its page on the line with who and
// when, as a dig does in a paper's brief and on its jacket.
const placeOf = (subject) => (subject.kind === 'annotation' && subject.page ? `on page ${subject.page}` : null);

// One of a project's digs under its paper's row or its board's in a
// lounge (Room.jsx, Unfolding): the dig read as a conversation, with the
// box to post in. The row over it says what it is on.
export default function ProjectDig({ project, dig: d, currentUser, onTalked }) {
  // A card's dig says its card beside who wrote it, "on …", as a mark's
  // dig says its page, in place of a line of its own.
  const card = d.subject.kind === 'card';
  const home = subjectHome(project, d.subject, d.uuid);
  return (
    <DigThread
      key={d.uuid}
      projectUuid={project.uuid} subject={d.subject.key} label={d.subject.label} dig={d.uuid} currentUser={currentUser} onChanged={onTalked}
      about={card ? (
        <span className="friend-dig-focus is-card">
          {home
            ? <a className="friend-dig-focus-on" href={appPath(home)}>on <PaperTitle title={d.subject.label} /></a>
            : <span className="friend-dig-focus-on">on <PaperTitle title={d.subject.label} /></span>}
        </span>
      ) : placeOf(d.subject) && (
        <span className="friend-dig-focus is-page">
          <a className="friend-dig-focus-on" href={appPath(subjectHome(project, d.subject, d.uuid))} data-document>{placeOf(d.subject)}</a>
        </span>
      )}
      lead={d.subject.shows && (
        <DigShown paper={project.papers.find((p) => p.sha256 === d.subject.paper_sha256)} shows={d.subject.shows} href={appPath(subjectHome(project, d.subject, d.uuid))} />
      )}
    />
  );
}

// Where a card's or an annotation's dig subject lives: the board a card is
// on, the viewer at an annotation with the dig open. A paper's is its
// brief, on this page.
function subjectHome(project, subject, dig) {
  if (subject.kind === 'annotation') return annotationViewerPath(project.uuid, subject.paper_sha256, { annotation: subject.annotation_uuid, dig });
  if (subject.board_uuid) return `/boards/${subject.board_uuid}`;
  return null;
}
