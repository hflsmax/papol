/**
 * Which end of the paper a key press asks for: 'start', 'end' or null.
 * Cmd+Up and Cmd+Down, as in any document on a Mac, with Ctrl standing in
 * where there is no Cmd. Shift held is extending a selection, and Alt is
 * somebody else's shortcut.
 */
export function paperEdgeDirection(event) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return null;
  if (event.key === 'ArrowUp') return 'start';
  if (event.key === 'ArrowDown') return 'end';
  return null;
}
