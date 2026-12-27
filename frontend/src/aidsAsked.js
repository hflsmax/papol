// Reading aids asked for from a paper's row: its Read glyph pressed with
// Cmd (Ctrl off the Mac) sets them going, where the viewer's gear has
// Prepare aids. The paper's text is read and sent from here, as it is
// for a paper a shelf asked them for (shelfAids.js), and the paper is
// asked after until they are kept, when its glyph turns gold (aided.js).
//
// How each paper asked for stands: { preparing: true } while its text is
// read and its aids are written, { refused: why } when they cannot be
// prepared, in words for the reader, and nothing once they are kept or
// the words were put away.

import { useSyncExternalStore } from 'react';
import { paperAids, preparePaperAids } from '../../shared/api/papers.js';
import { store as aided } from './aided.js';
import { textOf } from './shelfAids.js';

// What the viewer's gear says to a reader who may not have them prepared.
export const NOT_CHOSEN = 'This paper has no reading aids yet. They can be prepared by the readers and in the projects Papol’s admin has chosen.';

export function askedStore({
  ask = paperAids, read = textOf, prepare = preparePaperAids, kept = (sha256) => aided.add(sha256),
  wait = (again, ms) => setTimeout(again, ms),
} = {}) {
  let standing = new Map();
  const told = new Set();
  const say = (sha256, how) => {
    standing = new Map(standing);
    if (how) standing.set(sha256, how); else standing.delete(sha256);
    told.forEach((tell) => tell());
  };
  const refusal = (asked) => (asked?.status === 'off' ? NOT_CHOSEN
    : asked?.status === 'failed' ? 'This paper’s reading aids could not be prepared.'
      : asked?.why || 'This paper’s reading aids cannot be prepared.');
  // Being written: asked after again, less and less often, as the viewer
  // asks.
  const follow = (sha256, tries = 0) => wait(async () => {
    let asked;
    try { asked = await ask(sha256); } catch { asked = { status: 'pending' }; }
    if (asked?.status === 'ready') { kept(sha256); say(sha256, null); return; }
    if (asked?.status !== 'pending') { say(sha256, { refused: refusal(asked) }); return; }
    if (tries < 60) follow(sha256, tries + 1); else say(sha256, null);
  }, Math.min(20000, 4000 + tries * 1000));
  return {
    /** Set a paper's aids going, unless they are kept or being written. */
    async start(sha256, paper) {
      if (standing.get(sha256)?.preparing) return;
      say(sha256, { preparing: true });
      try {
        let asked = await ask(sha256);
        // A try that failed a moment ago is made again by asking again.
        if ((asked?.status === 'none' && asked.can_prepare) || asked?.status === 'failed') {
          asked = await prepare(sha256, await read(paper || { file_path: `${sha256}.pdf` }));
        }
        if (asked?.status === 'ready') { kept(sha256); say(sha256, null); return; }
        if (asked?.status === 'pending') { follow(sha256); return; }
        say(sha256, { refused: refusal(asked) });
      } catch (error) {
        say(sha256, { refused: error?.status === 422 ? 'This paper has no text to prepare aids from.' : error?.message || String(error) });
      }
    },
    dismiss(sha256) { if (standing.get(sha256)?.refused) say(sha256, null); },
    subscribe(tell) {
      told.add(tell);
      return () => told.delete(tell);
    },
    standing: () => standing,
  };
}

export const asked = askedStore();

// How the paper asked for from its row stands, if it was.
export function useAidsAsked(sha256) {
  return useSyncExternalStore(asked.subscribe, asked.standing, asked.standing).get(sha256) || null;
}
