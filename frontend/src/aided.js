// Which papers have reading aids kept (the Worker's papers/aids.ts,
// `aided`): a paper's row lights its Read glyph gold when they do.
//
// Every row asks about its own paper, and the rows of one page are asked
// about together: what is asked in the same moment goes in one request,
// and a paper is asked about once for as long as the page stands. A row
// that cannot be told (offline, a service that refuses) stays as it is.

import { useEffect, useSyncExternalStore } from 'react';
import { aidedPapers } from '../../shared/api/papers.js';

// The most digests in one request (the Worker's AIDED_MAX).
const PART = 2000;

export function aidedStore({ ask = aidedPapers, wait = (send) => setTimeout(send, 30) } = {}) {
  const asked = new Set();
  let waiting = [];
  let have = new Set();
  const told = new Set();
  const send = async () => {
    const digests = waiting;
    waiting = [];
    for (let at = 0; at < digests.length; at += PART) {
      try {
        const { sha256s } = await ask(digests.slice(at, at + PART));
        if (!sha256s?.length) continue;
        have = new Set([...have, ...sha256s]);
        told.forEach((tell) => tell());
      } catch {
        // Not told: these may be asked about again.
        digests.slice(at, at + PART).forEach((digest) => asked.delete(digest));
      }
    }
  };
  return {
    want(digests) {
      const fresh = digests.filter((digest) => digest && !asked.has(digest));
      if (!fresh.length) return;
      fresh.forEach((digest) => asked.add(digest));
      if (!waiting.length) wait(send);
      waiting.push(...fresh);
    },
    subscribe(tell) {
      told.add(tell);
      return () => told.delete(tell);
    },
    have: () => have,
    // A paper whose aids were seen to be kept some other way (asked for
    // from its row: aidsAsked.js).
    add(digest) {
      if (have.has(digest)) return;
      asked.add(digest);
      have = new Set([...have, digest]);
      told.forEach((tell) => tell());
    },
  };
}

export const store = aidedStore();

// The papers, of those named, known to have aids: a set of digests.
export function useAided(digests) {
  const key = digests.join(',');
  useEffect(() => { store.want(digests); }, [key]);
  return useSyncExternalStore(store.subscribe, store.have, store.have);
}
