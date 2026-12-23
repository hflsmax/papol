import React from 'react';
import { DigThread } from '../../../shared/ui/Talk.jsx';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { annotationViewerPath } from '../../../shared/api/projects.js';
import { appPath } from '../base';
import DigShown from './DigShown.jsx';

const SUBJECT_WORDS = { paper: 'Paper', card: 'Card', annotation: 'Annotation' };
// How a dig's subject reads over the dig opened in the lounge: a small word for what it is,
// then its name. A dig at a place in a paper is named by the paper, and
// says its page (`place`) on the line with who and when, as a dig does in
// a paper's brief and on its jacket.
function subjectWords(subject) {
  if (subject.kind === 'annotation' && subject.page && subject.paper_title) return { kind: SUBJECT_WORDS.paper, name: subject.paper_title, place: `on page ${subject.page}` };
  return { kind: SUBJECT_WORDS[subject.kind], name: subject.label, place: null };
}

// One dig, opened in the project's lounge (ProjectLounge.jsx) or under a
// row of the project's in the member's own Lounge (Room.jsx): what it is
// about, leading there, then the dig read as a conversation with the box
// to post in.
export default function ProjectDig({ project, dig: d, currentUser, onTalked, onOpenPaper }) {
  // A card's dig says its card beside who wrote it, "on …", as a mark's
  // dig says its page, in place of a line of its own.
  const card = d.subject.kind === 'card';
  const home = subjectHome(project, d.subject, d.uuid);
  return (
    <>
      {!card && <h3 className="project-talk-subject-line">
        <span className="project-card-kind">{subjectWords(d.subject).kind}</span>
        {d.subject.kind === 'paper' && onOpenPaper ? (
          <button type="button" className="project-talk-subject-open" onClick={() => onOpenPaper(d.subject.paper_sha256)}>
            <PaperTitle title={d.subject.label} />
          </button>
        ) : subjectHome(project, d.subject, d.uuid)
          ? <a href={appPath(subjectHome(project, d.subject, d.uuid))} data-document={d.subject.kind === 'annotation' || undefined}><PaperTitle title={subjectWords(d.subject).name} /></a>
          : <span><PaperTitle title={subjectWords(d.subject).name} /></span>}
      </h3>}
      <DigThread
        key={d.uuid}
        projectUuid={project.uuid} subject={d.subject.key} label={d.subject.label} dig={d.uuid} currentUser={currentUser} onChanged={onTalked}
        about={card ? (
          <span className="friend-dig-focus is-card">
            {home
              ? <a className="friend-dig-focus-on" href={appPath(home)}>on <PaperTitle title={d.subject.label} /></a>
              : <span className="friend-dig-focus-on">on <PaperTitle title={d.subject.label} /></span>}
          </span>
        ) : subjectWords(d.subject).place && (
          <span className="friend-dig-focus is-page">
            <a className="friend-dig-focus-on" href={appPath(subjectHome(project, d.subject, d.uuid))} data-document>{subjectWords(d.subject).place}</a>
          </span>
        )}
        lead={d.subject.shows && (
          <DigShown paper={project.papers.find((p) => p.sha256 === d.subject.paper_sha256)} shows={d.subject.shows} href={appPath(subjectHome(project, d.subject, d.uuid))} />
        )}
      />
    </>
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
