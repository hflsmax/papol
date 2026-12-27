import React from 'react';
import { plainTitle } from '../../../shared/texTitle.js';
import { useAided } from '../aided.js';
import { asked, useAidsPreparing } from '../aidsAsked.js';
import RowGlyph from './RowGlyph';

/**
 * Read, at the end of a paper's row: in my nook (NookDesk.jsx) and in
 * every other list (PaperQuick.jsx). Gold, and saying Read with aids,
 * for a paper with reading aids (aided.js).
 *
 * Pressed with Cmd (Ctrl off the Mac), a paper without aids has them
 * prepared instead of being opened (aidsAsked.js): the glyph beats while
 * they are written and turns gold when they are kept; of aids that
 * cannot be prepared the row says nothing. A paper that has
 * them opens in a new tab, as any link does.
 */
export default function ReadGlyph({ paper, className, ...link }) {
  const aided = useAided([paper.sha256]).has(paper.sha256);
  const preparing = useAidsPreparing(paper.sha256) && !aided;
  const name = plainTitle(paper.title);
  const says = aided ? 'Read with aids' : preparing ? 'Preparing aids' : 'Read';
  const press = (event) => {
    if (aided || event.button !== 0 || !(event.metaKey || event.ctrlKey)) { link.onClick?.(event); return; }
    event.preventDefault();
    event.stopPropagation();
    asked.start(paper.sha256, paper);
  };
  return (
    <a
      {...link}
      className={`${className} is-read${aided ? ' has-aids' : ''}${preparing ? ' is-preparing' : ''}`}
      data-document
      aria-label={aided ? `Read ${name} with aids` : preparing ? `Read ${name}. Preparing its aids` : `Read ${name}`}
      aria-busy={preparing || undefined}
      title={says}
      onClick={press}
    ><RowGlyph name="read" /></a>
  );
}
