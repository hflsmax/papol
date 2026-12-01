// A triple click takes the line, on a page whose text is laid a word at a
// time.
//
// A browser's triple click selects the block the pointer is in. In a text
// layer every span is a block of its own, so on a printed paper that is
// the run pdf.js made of the line, near enough the line itself. A scan's
// better words are laid one span a word (ocrText.js), and the same triple
// click took one word, as a double click had already. Here the third press
// selects the line the word is on instead: its spans from one line end to
// the next, a line end being the <br> pdf.js's TextLayer leaves after the
// last item of each line.

const isWord = (node) => node?.nodeName === 'SPAN' && !node.classList?.contains('search-highlight');

/**
 * The first and last spans of the line `span` is on: its siblings back to
 * the line end before it and on to the one after. Anything else laid in
 * the layer (the end-of-content block, a search highlight) ends a line
 * too, since none of them is ever inside one.
 */
export function lineOf(span) {
  if (!isWord(span)) return null;
  let first = span;
  while (isWord(first.previousSibling)) first = first.previousSibling;
  let last = span;
  while (isWord(last.nextSibling)) last = last.nextSibling;
  return { first, last };
}

/** Have a third press on a word of this text layer select its line. */
export function selectLineOnTripleClick(layer) {
  layer.addEventListener('mousedown', (event) => {
    if (event.button !== 0 || event.detail < 3) return;
    const line = lineOf(event.target.closest?.('.textLayer > span'));
    const selection = window.getSelection();
    if (!line || !selection) return;
    // The browser's own answer would be the one word.
    event.preventDefault();
    const range = document.createRange();
    range.setStartBefore(line.first.firstChild ?? line.first);
    range.setEndAfter(line.last.lastChild ?? line.last);
    selection.removeAllRanges();
    selection.addRange(range);
  });
}
