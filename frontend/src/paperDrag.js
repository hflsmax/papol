import { updatePaper } from '../../shared/api/papers.js';
import { addPaperToProject, listProjects } from '../../shared/api/projects.js';
import { plainTitle } from '../../shared/texTitle.js';
import { PAPER_DRAG_TYPE } from './desktopListings.js';

// A paper of the member's own nook, carried from its row to a shelf or a
// project in the rail (the sidebar, in the Mac app). On a shelf the paper
// moves there; on a project it is added, and stays on its shelf. Either
// way the member is told what happened.

const defaultApi = { updatePaper, addPaperToProject, listProjects };

export function carriesPaper(dataTransfer) {
  return Array.from(dataTransfer?.types ?? []).includes(PAPER_DRAG_TYPE);
}

// What a row hands over as its drag starts.
export function carryPaper(dataTransfer, paper) {
  dataTransfer.effectAllowed = 'copyMove';
  dataTransfer.setData(PAPER_DRAG_TYPE, JSON.stringify({ sha256: paper.sha256, shelfUuid: paper.shelf_uuid ?? null }));
  dataTransfer.setData('text/plain', plainTitle(paper.title));
}

// The paper a drop brought, or null when it brought something else.
export function carriedPaper(dataTransfer) {
  try {
    const carried = JSON.parse(dataTransfer.getData(PAPER_DRAG_TYPE));
    return typeof carried?.sha256 === 'string' ? carried : null;
  } catch {
    return null;
  }
}

// A shelf takes a paper as a move, a project as a copy.
export const dropEffectOn = (place) => (place.kind === 'project' ? 'copy' : 'move');

// `place` is `{ kind: 'shelf' | 'project', uuid, name }`. Answers
// `{ changed, text }`: what to tell the member, and whether the nook is
// now different. A refusal is thrown, with the server's words.
export async function placePaper(carried, place, api = defaultApi) {
  if (place.kind === 'project') {
    // Adding twice changes nothing, so the member is told it was there
    // rather than that it was added. If the asking fails, the add answers.
    const mine = await api.listProjects({ paperSha256: carried.sha256 }).catch(() => []);
    if (mine.some((p) => p.uuid === place.uuid && p.has_paper)) return { changed: false, text: `Already in ${place.name}` };
    await api.addPaperToProject(place.uuid, carried.sha256);
    return { changed: true, text: `Added to ${place.name}` };
  }
  if (carried.shelfUuid === place.uuid) return { changed: false, text: `Already on ${place.name}` };
  await api.updatePaper(carried.sha256, { shelf_uuid: place.uuid });
  return { changed: true, text: `Moved to ${place.name}` };
}
