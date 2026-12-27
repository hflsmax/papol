// Reading aids asked for from a paper's row: its Read glyph pressed with
// Cmd (Ctrl off the Mac) sets them going, where the viewer's gear has
// Prepare aids. The paper's text is read and sent from here, as it is
// for a paper a shelf asked them for (shelfAids.js), and the paper is
// asked after until they are kept, when its glyph turns gold (aided.js).
//
// The papers being prepared are kept here: one is among them while its
// text is read and its aids are written, and no longer once they are
// kept or cannot be prepared, of which nothing is said on the row.

import { useSyncExternalStore } from 'react';
import { paperAids, preparePaperAids } from '../../shared/api/papers.js';
import { store as aided } from './aided.js';
import { textOf } from './shelfAids.js';

export function askedStore({
  ask = paperAids, read = textOf, prepare = preparePaperAids, kept = (sha256) => aided.add(sha256),
  wait = (again, ms) => setTimeout(again, ms),
} = {}) {
  let preparing = new Set();
  const told = new Set();
  const say = (sha256, is) => {
    preparing = new Set(preparing);
    if (is) preparing.add(sha256); else preparing.delete(sha256);
    told.forEach((tell) => tell());
  };
  // Being written: asked after again, less and less often, as the viewer
  // asks.
  const follow = (sha256, tries = 0) => wait(async () => {
    let asked;
    try { asked = await ask(sha256); } catch { asked = { status: 'pending' }; }
    if (asked?.status === 'ready') kept(sha256);
    if (asked?.status === 'pending' && tries < 60) follow(sha256, tries + 1); else say(sha256, false);
  }, Math.min(20000, 4000 + tries * 1000));
  return {
    /** Set a paper's aids going, unless they are kept or being written. */
    async start(sha256, paper) {
      if (preparing.has(sha256)) return;
      say(sha256, true);
      try {
        let asked = await ask(sha256);
        // A try that failed a moment ago is made again by asking again.
        if ((asked?.status === 'none' && asked.can_prepare) || asked?.status === 'failed') {
          asked = await prepare(sha256, await read(paper || { file_path: `${sha256}.pdf` }));
        }
        if (asked?.status === 'pending') { follow(sha256); return; }
        if (asked?.status === 'ready') kept(sha256);
      } catch {
        // Not prepared: the glyph is as it was, to be pressed again.
      }
      say(sha256, false);
    },
    subscribe(tell) {
      told.add(tell);
      return () => told.delete(tell);
    },
    preparing: () => preparing,
  };
}

export const asked = askedStore();

// Whether the paper's aids, asked for from its row, are being prepared.
export function useAidsPreparing(sha256) {
  return useSyncExternalStore(asked.subscribe, asked.preparing, asked.preparing).has(sha256);
}
