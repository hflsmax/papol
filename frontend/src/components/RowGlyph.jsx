import React from 'react';

// The glyphs of what is done with a paper from its row: in the nook
// (NookDesk.jsx) and wherever a paper is a row of someone else's list
// (PaperQuick.jsx).
export default function RowGlyph({ name }) {
  const paths = {
    // Two filled pages, the spine the gap between them.
    read: <path fill="currentColor" d="M6.8 4.5C5.7 3.7 4.3 3.4 2.5 3.5v8.2c1.8-.1 3.2.2 4.3 1zM9.2 4.5c1.1-.8 2.5-1.1 4.3-1v8.2c-1.8-.1-3.2.2-4.3 1z" />,
    edit: <><path d="M3.2 12.8h2.7L12.8 5.9 10.1 3.2 3.2 10.1z" /><path d="M8.7 4.6l2.7 2.7" /></>,
    remove: <><path d="M2.6 4h10.8" /><path d="M6.2 4V2.7h3.6V4" /><path d="M4.1 4l.5 9.1a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9L11.9 4" /><path d="M6.7 6.6v5.2M9.3 6.6v5.2" /></>,
    // Into the tray: the same sign as Add to my nook where it is said in
    // words (ActionGlyph.jsx, `add`).
    add: <><path d="M8 2.6v6.2M5 5.7h6" /><path d="M2.8 9.6v2.6a.7.7 0 0 0 .7.7h9a.7.7 0 0 0 .7-.7V9.6" /></>,
    // Already in my nook: the way to my own copy there, an arrow out of
    // this page.
    kept: <><path d="M7 3.4H4a.9.9 0 0 0-.9.9v7.7a.9.9 0 0 0 .9.9h7.7a.9.9 0 0 0 .9-.9V9" /><path d="M9.5 2.9h3.6v3.6M13 3L7.6 8.4" /></>,
  };
  return <svg className="desk-tool-glyph" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
