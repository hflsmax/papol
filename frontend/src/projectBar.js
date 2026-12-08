// What a member's projects bring into their own nook (NookDesk.jsx). A
// paper they keep that a project of theirs holds says so on its bar, in
// the member's own colour for that project (`color` on a project in
// their nook), as a shelf's is. A project they chose to have listed in
// their nook (`shows_in_nook`, set in the project's Manage) also brings
// its other papers, listed with their own.

// Every paper the nook lists: the member's own, then the papers they do
// not keep of the projects they chose to list. Such a paper is on no
// shelf, has none of their tags and cannot be pinned; it counts as added
// when the first of those projects took it.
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

// The marks of a row's bar, top to bottom: its shelf's colour when the
// member keeps the paper, then each of its projects' (`project: true`).
// A shelf's is drawn whole and a project's as a column of dots
// (`BarMarks` in NookDesk.jsx); a bar with no mark is one grey length.
export function barMarks(row, shelf, projects = []) {
  return [
    row.kept && shelf?.color ? { color: shelf.color, project: false } : null,
    ...projectsOf(row, projects).map((project) => (project.color ? { color: project.color, project: true } : null)),
  ].filter(Boolean);
}

// What the bar says under the pointer: where the paper is.
export function barLabel(row, shelf, projects = []) {
  const names = projectsOf(row, projects).map((project) => project.name);
  return [row.kept && shelf ? `On ${shelf.name}` : null, names.length ? `In ${names.join(', ')}` : null].filter(Boolean).join(' · ');
}
