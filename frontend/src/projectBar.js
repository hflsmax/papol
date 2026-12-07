// What a member's projects bring into their own nook (NookDesk.jsx): the
// papers of their projects listed with their own, and the colours each
// row's bar wears. A project's colour is the member's own for it
// (`color` on a project in their nook), as a shelf's is.

// Every paper the nook lists: the member's own, then the papers of their
// projects that they do not keep, each as a row the list can draw. Such
// a paper is on no shelf, has none of their tags and cannot be pinned;
// it counts as added when its first project took it.
export function nookRows(nook) {
  const theirs = (nook.project_papers ?? []).map((paper) => ({
    ...paper, created_at: paper.added_at, shelf_uuid: null, tags: [], pinned: false, kept: false,
  }));
  return [...nook.papers.map((paper) => ({ ...paper, kept: true })), ...theirs];
}

// The projects a row is in, of those the nook names, in the nook's order.
export function projectsOf(row, projects = []) {
  const held = new Set(row.project_uuids ?? []);
  return projects.filter((project) => held.has(project.uuid));
}

// The colours of a row's bar, top to bottom: its shelf's when the member
// keeps the paper, then each of its projects'.
export function barColors(row, shelf, projects = []) {
  return [row.kept ? shelf?.color : null, ...projectsOf(row, projects).map((project) => project.color)].filter(Boolean);
}

// The bar's paint: one colour whole, or several in equal lengths one
// under another with a hair of the row between them. None is left to
// the stylesheet's own grey.
export function barPaint(colors) {
  if (!colors.length) return undefined;
  if (colors.length === 1) return colors[0];
  const at = (n) => `${+((100 * n) / colors.length).toFixed(3)}%`;
  const stops = colors.flatMap((color, i) => {
    const from = i === 0 ? '0%' : `calc(${at(i)} + 1px)`;
    const last = i === colors.length - 1;
    const to = last ? '100%' : `calc(${at(i + 1)} - 1px)`;
    return last ? [`${color} ${from} ${to}`] : [`${color} ${from} ${to}`, `transparent ${to} calc(${at(i + 1)} + 1px)`];
  });
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}

// What the bar says under the pointer: where the paper is.
export function barLabel(row, shelf, projects = []) {
  const names = projectsOf(row, projects).map((project) => project.name);
  return [row.kept && shelf ? `On ${shelf.name}` : null, names.length ? `In ${names.join(', ')}` : null].filter(Boolean).join(' · ');
}
