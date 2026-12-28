import React from 'react';
import Glyph from './DesktopGlyph';

// Where a list has nothing yet: the place's own glyph over a few words,
// as the Mac's empty pane has it. Still, so it is not taken for loading.
export default function EmptyPlace({ glyph, label }) {
  return (
    <div className="empty-place" role="status">
      <Glyph name={glyph} />
      <strong>{label}</strong>
    </div>
  );
}

// The same inside a table that keeps its head: the columns are named over
// the one row that says nothing is in them.
export function EmptyBody({ columns, glyph, label }) {
  return (
    <tbody className="empty-body">
      <tr><td colSpan={columns}><EmptyPlace glyph={glyph} label={label} /></td></tr>
    </tbody>
  );
}
