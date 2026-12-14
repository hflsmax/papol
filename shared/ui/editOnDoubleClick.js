// A double-click on the reader's own words opens them to be reworded,
// where the pencil or the word "edit" would: what they said in a dig or a
// thread, a reply, why a paper matters to them, its summary. Words that
// are not theirs keep the double-click as it is, picking out a word.
//
// A double-click on something that acts by itself (a link, a name, a
// picture that opens, a button, a box being typed in) is that thing's,
// and so is one made with a key held, which is how a selection is grown.
const ACTS = 'a, button, input, textarea, select, summary, label, [contenteditable], [role="button"]';

export function asksEdit(event) {
  if (event.button || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return false;
  const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
  return !target?.closest?.(ACTS);
}

// What goes on the words: `{...editOnDoubleClick(start)}`. With no `start`
// (not the reader's own, or already being reworded) it is nothing.
export function editOnDoubleClick(start) {
  if (!start) return {};
  return {
    onDoubleClick: (event) => {
      if (!asksEdit(event)) return;
      event.preventDefault();
      // The word the double-click picked out goes with the words it was in.
      globalThis.getSelection?.()?.removeAllRanges();
      start();
    },
  };
}
