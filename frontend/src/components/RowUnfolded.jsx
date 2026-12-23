import React from 'react';
import ThreadJacket from './ThreadJacket';

// What stands under a row of a project's, unfolded where it is: in the
// project's own lounge (ProjectLounge.jsx) and in the member's Lounge,
// where the project's rows are listed too (Room.jsx).
//
// A board's jacket comes first under its row (`renderBoard`). A paper's is
// only its ways in, which stand on the row itself, so nothing of the
// jacket stands under it. Then the digs when there are any, each shown
// whole (`renderDig`): the row was unfolded to read them.
export function RowUnfolded({ row, renderBoard, renderDig }) {
  const hasDigs = row.digs?.length > 0;
  // A paper with no digs has nothing under its row: its ways in are on it.
  if (row.kind !== 'board' && !hasDigs) return null;
  return (
    <li className="room-row-open is-unfolded">
      {row.kind === 'board' && <div className="room-jacket is-board">{renderBoard(row.board.uuid)}</div>}
      {hasDigs && (
        <ul className="room-rows room-digs" aria-label="Digs">
          {row.digs.map((each) => (
            <li key={each.key} className={`room-row-open is-shown${row.kind === 'paper' ? ' of-paper' : ''}`} data-dig={each.dig.uuid}>
              <div className="project-talk-panel">{renderDig(each.dig)}</div>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

// A thread opened under its own row, where it is read and replied in.
export function ThreadUnfolded({ thread, currentUser, onRemoved }) {
  return (
    <li className="room-row-open">
      <ThreadJacket key={thread} threadUuid={thread} currentUser={currentUser} hideBack onRemoved={onRemoved} />
    </li>
  );
}
