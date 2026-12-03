const isTextEditor = (element) => (
  element?.isContentEditable
  || element?.tagName === 'INPUT'
  || element?.tagName === 'TEXTAREA'
  || element?.tagName === 'SELECT'
);

/**
 * Put the words of Papol's PDF selection on the system clipboard, in place
 * of whatever the browser would have copied.
 *
 * The viewer removes the native Range after selection so virtualized PDF
 * text layers can be discarded safely. WebKit therefore has no native
 * selection left when macOS sends Copy; this supplies the snapshotted text.
 * A caller holding a snapshot passes the native selection, so that words
 * selected somewhere else since are left to the browser. A caller that read
 * the text from the native selection itself passes none.
 */
export function copySelectionSnapshot(event, text, nativeSelection = null) {
  if (!text || isTextEditor(event.target) || (nativeSelection && !nativeSelection.isCollapsed)) {
    return false;
  }
  if (!event.clipboardData?.setData) return false;
  event.clipboardData.setData('text/plain', text);
  event.preventDefault();
  return true;
}
