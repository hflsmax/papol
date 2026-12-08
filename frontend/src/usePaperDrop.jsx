import React, { useEffect, useRef, useState } from 'react';
import { carriedPapers, carriesPaper, dropEffectOn, placePapers } from './paperDrag.js';

// How long the member is told what became of a paper they dropped.
const TOLD_MS = 4000;

const keyOf = (place) => `${place.kind}:${place.uuid}`;

// The shelves and projects of a rail as places a dragged paper can be
// dropped (paperDrag.js). `dropProps(place)` goes on a place's row;
// `isOver(place)` says the paper is held over it, so it can light up; and
// `notice` is what to tell the member afterwards, for <PaperPlaced>.
// `onChanged` hears that the nook is now different.
export function usePaperDrop({ onChanged } = {}) {
  const [over, setOver] = useState(null);
  const [notice, setNotice] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const tell = (next) => {
    setNotice(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(null), TOLD_MS);
  };

  const dropProps = (place) => {
    const key = keyOf(place);
    const hold = (event) => {
      if (!carriesPaper(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = dropEffectOn(place);
      setOver(key);
    };
    return {
      onDragEnter: hold,
      onDragOver: hold,
      onDragLeave: (event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        setOver((current) => (current === key ? null : current));
      },
      onDrop: async (event) => {
        if (!carriesPaper(event.dataTransfer)) return;
        event.preventDefault();
        setOver(null);
        const carried = carriedPapers(event.dataTransfer);
        if (!carried) return;
        try {
          const { changed, text, failed } = await placePapers(carried, place);
          tell({ text, plain: !changed, failed });
          if (changed) onChanged?.();
        } catch (failure) {
          tell({ text: failure?.message || 'That did not work. Try again.', failed: true });
        }
      },
    };
  };

  return { dropProps, isOver: (place) => over === keyOf(place), notice };
}

// What became of the paper, in the window's corner for a few seconds
// (shared/fileDropStyles.js). The tick is for something done: a notice
// that nothing changed (`plain`, "Already in …") has none.
export function PaperPlaced({ notice }) {
  if (!notice) return null;
  return (
    <div className={`desk-file-drop-notice${notice.failed ? '' : ' is-done'}`} role={notice.failed ? 'alert' : 'status'}>
      {!notice.failed && !notice.plain && <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg>}
      {notice.text}
    </div>
  );
}
