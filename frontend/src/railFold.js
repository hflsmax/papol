// A part of a rail folded to its heading on a phone, where the rail stands
// over the page's own rows and pushes them down. Folded until the member
// opens it; the choice is kept in this browser under `key`. It is the live
// state of a control, so pressing the heading again is how it is undone.
function storage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function railFold(key) {
  return {
    folded() {
      try { return storage()?.getItem(key) !== 'yes'; } catch { return true; }
    },
    remember(folded) {
      try {
        if (folded) storage()?.removeItem(key);
        else storage()?.setItem(key, 'yes');
      } catch { /* A private window may refuse storage; the fold lasts the visit. */ }
    },
  };
}
