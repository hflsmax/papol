import { updatePaper } from '../../shared/api/papers.js';
import { addPaperToProject, listProjects } from '../../shared/api/projects.js';
import { plainTitle } from '../../shared/texTitle.js';
import { PAPER_DRAG_TYPE } from './desktopListings.js';
import { sendProjectAids } from './shelfAids.js';

// A paper of the member's own nook, carried from its row to a shelf or a
// project in the rail (the sidebar, in the Mac app). On a shelf the paper
// moves there; on a project it is added, and stays on its shelf. Either
// way the member is told what happened.

const defaultApi = { updatePaper, addPaperToProject, listProjects, sendProjectAids };

export function carriesPaper(dataTransfer) {
  return Array.from(dataTransfer?.types ?? []).includes(PAPER_DRAG_TYPE);
}

// What a row hands over as its drag starts: its own paper, or every
// paper picked with it (paperSelection.js), in the order they are listed.
export function carryPapers(dataTransfer, papers) {
  dataTransfer.effectAllowed = 'copyMove';
  dataTransfer.setData(PAPER_DRAG_TYPE, JSON.stringify(papers.map((paper) => ({ sha256: paper.sha256, shelfUuid: paper.shelf_uuid ?? null }))));
  dataTransfer.setData('text/plain', papers.map((paper) => plainTitle(paper.title)).join('\n'));
}

export const carryPaper = (dataTransfer, paper) => carryPapers(dataTransfer, [paper]);

// The papers a drop brought, or null when it brought something else.
export function carriedPapers(dataTransfer) {
  try {
    const carried = JSON.parse(dataTransfer.getData(PAPER_DRAG_TYPE));
    const papers = (Array.isArray(carried) ? carried : [carried]).filter((paper) => typeof paper?.sha256 === 'string');
    return papers.length ? papers : null;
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
    const answer = await api.addPaperToProject(place.uuid, carried.sha256);
    // A project that asks for reading aids: the paper's text is sent now.
    api.sendProjectAids?.(answer, carried.sha256);
    return { changed: true, text: `Added to ${place.name}` };
  }
  if (carried.shelfUuid === place.uuid) return { changed: false, text: `Already on ${place.name}` };
  await api.updatePaper(carried.sha256, { shelf_uuid: place.uuid });
  return { changed: true, text: `Moved to ${place.name}` };
}

const counted = (n) => `${n} ${n === 1 ? 'paper' : 'papers'}`;

// Several papers dropped together: each is placed as one is, and the
// member is told once. Answers `{ changed, text, failed }`. One paper is
// told as placePaper tells it, and its refusal is thrown; of several,
// those that could not be placed are counted with the first reason
// (`failed`), and the rest stay placed.
export async function placePapers(carried, place, api = defaultApi) {
  if (carried.length === 1) return placePaper(carried[0], place, api);
  let placed = 0;
  let already = 0;
  let refusal = null;
  let refused = 0;
  for (const paper of carried) {
    try {
      if ((await placePaper(paper, place, api)).changed) placed += 1; else already += 1;
    } catch (failure) {
      refused += 1;
      refusal ??= failure?.message || 'That did not work. Try again.';
    }
  }
  const [did, was] = place.kind === 'project' ? ['Added', 'in'] : ['Moved', 'on'];
  if (refused) {
    const text = placed
      ? `${did} ${placed} of ${counted(carried.length)} to ${place.name}. ${refusal}`
      : refusal;
    return { changed: placed > 0, text, failed: true };
  }
  if (!placed) return { changed: false, text: `All ${carried.length} already ${was} ${place.name}` };
  const rest = already ? `; ${already} ${already === 1 ? 'was' : 'were'} already there` : '';
  return { changed: true, text: `${did} ${counted(placed)} to ${place.name}${rest}` };
}
