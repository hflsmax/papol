import React from 'react';

// A figure on a disc or a pill, at its very middle. Laid out as a line of
// text it is set on whole pixels of its own, half a pixel off centre one
// way or the other wherever the disc falls; so the line only keeps the
// room (unseen), and the figure is drawn as picture text anchored at the
// middle of it, as an avatar's initial is (shared/ui/Avatar.jsx). The
// disc itself must be positioned.
export default function DiscText({ children }) {
  return (
    <>
      <span className="disc-text-room">{children}</span>
      <svg className="disc-text" aria-hidden="true"><text x="50%" y="50%" dy=".36em" textAnchor="middle">{children}</text></svg>
    </>
  );
}
