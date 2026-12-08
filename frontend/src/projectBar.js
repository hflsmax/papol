// The colours a paper's bar wears in its user's own nook (NookDesk.jsx).
// A nook lists only the papers its user keeps; one that a project of
// theirs holds too says so on its bar, in the member's own colour for
// that project (`color` on a project in their nook), as a shelf's is.

// The projects a paper is in, of those the nook names, in the nook's order.
export function projectsOf(paper, projects = []) {
  const held = new Set(paper.project_uuids ?? []);
  return projects.filter((project) => held.has(project.uuid));
}

// The colours of a paper's bar, top to bottom: its shelf's, then each of
// its projects'.
export function barColors(paper, shelf, projects = []) {
  return [shelf?.color, ...projectsOf(paper, projects).map((project) => project.color)].filter(Boolean);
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
export function barLabel(paper, shelf, projects = []) {
  const names = projectsOf(paper, projects).map((project) => project.name);
  return [shelf ? `On ${shelf.name}` : null, names.length ? `In ${names.join(', ')}` : null].filter(Boolean).join(' · ');
}
