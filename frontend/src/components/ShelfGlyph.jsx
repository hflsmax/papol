import React from 'react';

// Books standing on a shelf: the sign that leads a box where a paper's
// shelf is chosen, as "#" leads the box of its tags.
export default function ShelfGlyph() {
  return (
    <svg className="shelf-glyph" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 3v8.5M6.5 3v8.5M9.2 4.2l2.6 7.3M2 13.5h12" />
    </svg>
  );
}
