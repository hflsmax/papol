import React from 'react';

// Where a list has nothing yet, the rows it will hold, drawn empty and
// fading out: the place says what goes in it without a sentence. `shape`
// is the row drawn: a paper (two lines and a fact at its end), a face
// (someone's picture, then two lines) or a project (a name, then its
// people). A screen reader hears `label` in its place.
const WIDTHS = [62, 44, 53];

function Lines({ at }) {
  return (
    <span className="ghost-lines">
      <i style={{ width: `${WIDTHS[at % WIDTHS.length]}%` }} /><i style={{ width: `${WIDTHS[at % WIDTHS.length] * 0.55}%` }} />
    </span>
  );
}

export default function GhostRows({ label, shape = 'paper', rows = 3 }) {
  return (
    <div className={`ghost-rows is-${shape}`} role="img" aria-label={label}>
      {Array.from({ length: rows }, (_, at) => (
        <span key={at} className="ghost-row">
          {shape === 'face' && <i className="ghost-face" />}
          <Lines at={at} />
          {shape === 'project'
            ? <span className="ghost-crowd">{Array.from({ length: 3 - at % 2 }, (__, n) => <i key={n} className="ghost-face" />)}</span>
            : <i className="ghost-end" />}
        </span>
      ))}
    </div>
  );
}

// The same inside a table that keeps its head: the columns are named, and
// the rows under them wait.
export function GhostBody({ columns, rows = 3 }) {
  return (
    <tbody className="ghost-body" aria-hidden="true">
      {Array.from({ length: rows }, (_, at) => (
        <tr key={at}>
          <td className="desk-col-title"><Lines at={at} /></td>
          {Array.from({ length: columns - 1 }, (__, n) => <td key={n}><i className="ghost-end" /></td>)}
        </tr>
      ))}
    </tbody>
  );
}
