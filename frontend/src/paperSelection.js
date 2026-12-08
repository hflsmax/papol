// The papers picked in the member's nook by the bars of their rows, to be
// carried together to a shelf or a project (paperDrag.js). A selection is
// `{ picked, anchor }`: the digests picked, and the one a range is
// stretched from.

export const NOTHING_PICKED = Object.freeze({ picked: new Set(), anchor: null });

// A bar pressed. `order` is the digests of the rows that can be picked,
// as listed. Plain, the paper alone is picked, or let go when it was the
// only one; with `toggle` (Cmd, or Ctrl off the Mac) it joins or leaves
// those picked; with `range` (Shift) every row from the anchor to it is
// picked, added to the others when `toggle` is held too.
export function pickPaper(selection, sha256, { toggle = false, range = false } = {}, order = []) {
  const { picked, anchor } = selection;
  if (range && anchor != null && order.includes(anchor) && order.includes(sha256)) {
    const [from, to] = [order.indexOf(anchor), order.indexOf(sha256)].sort((a, b) => a - b);
    return { picked: new Set([...(toggle ? picked : []), ...order.slice(from, to + 1)]), anchor };
  }
  if (toggle) {
    const next = new Set(picked);
    if (!next.delete(sha256)) next.add(sha256);
    return { picked: next, anchor: sha256 };
  }
  if (picked.size === 1 && picked.has(sha256)) return NOTHING_PICKED;
  return { picked: new Set([sha256]), anchor: sha256 };
}

// What goes with a row taken by its bar: every picked paper when it is
// one of them, as listed; the paper alone when it is not.
export function papersTaken(picked, paper, listed) {
  if (!picked.has(paper.sha256)) return [paper];
  return listed.filter((p) => picked.has(p.sha256));
}

// Cmd on a Mac, Ctrl elsewhere.
export const togglesPick = (event, platform = globalThis.navigator?.platform ?? '') =>
  (/Mac|iPhone|iPad/.test(platform) ? event.metaKey : event.ctrlKey);
