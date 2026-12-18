// The shelf open in the member's own nook, as `{ uuid, name }`, or null
// when the nook shows all their papers or another page is open. A paper
// brought in while a shelf is open starts on that shelf: the upload's
// form and a folder's review open with it chosen. Set by the nook's lists
// (NookDesk, DesktopDesk).
let open = null;

export function setOpenShelf(shelf) {
  open = shelf ? { uuid: shelf.uuid, name: shelf.name } : null;
}

export function openShelf() {
  return open;
}

// The shelf a PDF dropped on the window starts on: let go over the jacket
// of a paper the member keeps (PaperJacket.jsx, `data-shelf`), that
// paper's shelf; anywhere else, the shelf that is open.
export function shelfDroppedOn(target) {
  const uuid = target?.closest?.('[data-shelf]')?.dataset.shelf;
  return uuid ? { uuid } : open;
}

// The shelf a new paper starts on, among the member's shelves: the one
// that was open if the nook still has it, else their default shelf, else
// their first.
export function startingShelf(shelves, wanted = null) {
  const kept = wanted && shelves.find((shelf) => shelf.uuid === wanted.uuid);
  return (kept || shelves.find((shelf) => shelf.is_default) || shelves[0])?.uuid || '';
}
