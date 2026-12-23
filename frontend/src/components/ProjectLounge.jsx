import React, { useEffect, useMemo } from 'react';
import { startThread } from '../../../shared/api/friends.js';
import { FacesLead } from '../../../shared/ui/Face.jsx';
import ThreadComposer from '../../../shared/ui/ThreadComposer.jsx';
import { loungeRows } from '../projectLounge.js';
import { LoungeRows } from './Room';

/**
 * A project's lounge: what its members did in the project, newest first,
 * and the threads they start here and reply in. It is the Lounge's own
 * box, card and rows (ThreadComposer.jsx; Room.jsx, LoungeRows), for the
 * project's members in place of a member's friends: only they see it.
 *
 * A row is pressed and unfolds where it is, as every row of the Lounge
 * does, and pressed again it folds: a paper's ways in stand on its row
 * with the project's digs on it under it, a board shows its jacket and the
 * digs on its cards, a thread is read and replied in. This is the one list
 * of the project's digs the desk has; a dig is always under the paper or
 * the board it is on, so one on a paper taken out of the project, or on a
 * board no longer listed, is not here. The list is never left, so the
 * lounge has no step back.
 *
 * A thread has an address in the project, for the mail and the Inbox to
 * lead to (`thread`): come to by it, its row is unfolded and brought into
 * view, and the address is let go (`onOpenThread`), since the row says
 * what is open from there on.
 */
export default function ProjectLounge({ project, currentUser, thread = null, onOpenThread, onStarted, onRead, onReadPaper, onChanged, onOpenCanvas }) {
  const rows = useMemo(() => loungeRows(project), [project]);
  const others = project.members.map((m) => m.user).filter((user) => user.uuid !== currentUser.uuid);
  // The rows unfold theirs first (a child's effect runs before this one).
  useEffect(() => {
    if (thread) onOpenThread(null, { replace: true });
  }, [thread]);
  return (
    <FacesLead.Provider value>
      <section className="project-lounge" aria-label="Lounge">
        <ThreadComposer
          currentUser={currentUser} people={others} mentionLabel="Mention a member" papers={project.papers}
          onSend={async ({ words, files, mentions }) => onStarted(await startThread(words, files, mentions, project.uuid))}
        />
        {/* With nothing done in the project yet there is only the box above. */}
        {rows.length > 0 && (
          <LoungeRows
            rows={rows} who="Members" keptAs={`papol:project-open:${project.uuid}`} arrived={thread ? `thread:${thread}` : null}
            projectOf={() => project} currentUser={currentUser}
            onRead={onRead} onReadPaper={onReadPaper} onChanged={onChanged} onOpenCanvas={onOpenCanvas}
          />
        )}
      </section>
    </FacesLead.Provider>
  );
}
