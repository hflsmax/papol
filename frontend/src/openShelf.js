// The shelf a paper brought in starts on, as `{ uuid }` or
// `{ uuid, name }`, or null for the member's default shelf. While the
// jacket of a paper they keep is open it is that paper's shelf, wherever
// in the window the PDF is let go and however the jacket was reached
// (PaperJacket.jsx). Otherwise it is the shelf open in their own nook
// (NookDesk, DesktopDesk), and null when the nook shows all their papers
// or another page is open. The upload's form and a folder's review open
// with it chosen.
let open = null;
let jacket = null;

export function setOpenShelf(shelf) {
  open = shelf ? { uuid: shelf.uuid, name: shelf.name } : null;
}

export function setJacketShelf(uuid) {
  jacket = uuid ? { uuid } : null;
}

export function openShelf() {
  return jacket ?? open;
}

// The shelf a new paper starts on, among the member's shelves: the one
// that was open if the nook still has it, else their default shelf, else
// their first.
export function startingShelf(shelves, wanted = null) {
  const kept = wanted && shelves.find((shelf) => shelf.uuid === wanted.uuid);
  return (kept || shelves.find((shelf) => shelf.is_default) || shelves[0])?.uuid || '';
}
