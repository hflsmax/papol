import React, { useEffect, useState } from 'react';
import { addToNook } from '../../../shared/api/papers.js';
import { paperName } from '../../../shared/paperName.js';
import { plainTitle } from '../../../shared/texTitle.js';
import { useAided } from '../aided.js';
import { appPath } from '../base';
import Fondness from './Fondness';
import HintPop from './HintPop';
import RowGlyph from './RowGlyph';

/**
 * What is done with a paper straight from its row, without opening it:
 * read it, and add it to my nook. Each a glyph, drawn and lit as the
 * tools at the end of a row of the nook are (NookDesk.jsx), and there as
 * they are: under the pointer or with focus, and always for a finger. On a paper's
 * row in the Lounge and in a project's lounge (Room.jsx), in a project's
 * Papers (ProjectPage.jsx), in someone else's nook (Nook.jsx), and in my
 * own nook on the rows of what I do not keep: a project's papers listed
 * there, and Passing (NookDesk.jsx).
 *
 * A paper I already keep says so in the same place: an arrow out of the tray,
 * leading to my own copy. `inNook` unsaid, the row does not know, and
 * offers only Read. Read is gold, and says Read with aids, for a paper with
 * reading aids (aided.js).
 *
 * With `fondness` said or null (a project's Papers), a paper I keep has
 * its heart after that arrow, as its row in my nook has: how fond I am of
 * it, mine to say from here. `onChanged` then reads the list again.
 * What a row adds of its own (taking the paper out of a project) follows
 * as `children`.
 */
export default function PaperQuick({ paper, inNook = null, read, fondness, onAdded, onChanged, className = '', children }) {
  // Added from here, the row says so at once, before its list is read again.
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(null);
  useEffect(() => { setAdded(false); }, [paper.sha256]);
  const name = plainTitle(paper.title);
  const aided = useAided([paper.sha256]).has(paper.sha256);
  const kept = inNook || added;
  const add = async () => {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      await addToNook(paper.sha256);
      setAdded(true);
      await onAdded?.();
    } catch (err) {
      setRefused(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className={`paper-quick${className ? ` ${className}` : ''}`} role="group" aria-label="Paper actions">
      <a className={`row-tool is-read${aided ? ' has-aids' : ''}`} data-document aria-label={`Read ${name}${aided ? ' with aids' : ''}`} title={aided ? 'Read with aids' : 'Read'} {...read}><RowGlyph name="read" /></a>
      {inNook != null && (kept ? (
        <>
        <a className="row-tool is-kept" href={appPath(`/paper/${paperName(paper.sha256)}`)} aria-label={`${name} is in my nook: show it there`} title="In my nook"><RowGlyph name="kept" /></a>
        {fondness !== undefined && <Fondness sha256={paper.sha256} fondness={fondness} className="quick-fondness" size={16} onChanged={onChanged} />}
        </>
      ) : (
        <span className="hint-anchor">
          <button type="button" className="row-tool" disabled={busy} aria-label={`Add ${name} to my nook`} title="Add to my nook" onClick={add}><RowGlyph name="add" /></button>
          {refused && <HintPop text={refused} onClose={() => setRefused(null)} />}
        </span>
      ))}
      {children}
    </span>
  );
}
