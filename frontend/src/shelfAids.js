// Reading aids for the papers a shelf, or a project, asked them for.
//
// A user chosen to have reading aids prepared may say of a shelf that
// every paper put on it has its aids prepared unasked ("Auto aids" in
// NookManager.jsx). The aids are written from the pages' text as a
// browser reads it, which the Worker never does (papers/aids.ts): so the
// service names the papers that wait (`aids.wanted` on the user's own
// nook), and their text is read and sent from here, behind the page, one
// paper at a time. The viewer does the same for a waiting paper it opens.
//
// A project the admin said so of asks the same of every paper put in it
// (migration 0085): the answer to putting one in says it waits
// (`aids_wanted`), and its text is sent then, by whoever put it there.

import { fileHeaders, forgetWantedAids, paperAids, pdfHref, preparePaperAids } from '../../shared/api/papers.js';
import { paperText } from '../../shared/paperText.js';

// The text of a paper's pages, read from its PDF. PDF.js is brought in
// when the first paper is read, as the upload brings it in.
export async function textOf(paper) {
  const [{ pdfjs }, { pdfFetchCredentials }] = await Promise.all([import('./pdfIdentifier.js'), import('./pdfFetch.js')]);
  const { lib, worker } = await pdfjs();
  const href = pdfHref(paper);
  const task = lib.getDocument({
    url: href, httpHeaders: fileHeaders(), worker, withCredentials: pdfFetchCredentials(href) === 'include',
    disableFontFace: true, isEvalSupported: false, verbosity: 0,
  });
  try {
    return await paperText(await task.promise);
  } finally {
    task.destroy().catch(() => {});
  }
}

// Sends one waiting paper's text. False when no more can be prepared for
// now (the month's count is reached), so the rest wait.
export async function sendOne(sha256, paper, { ask = paperAids, read = textOf, prepare = preparePaperAids, forget = forgetWantedAids } = {}) {
  const asked = await ask(sha256);
  if (!(asked?.status === 'none' && asked.can_prepare && asked.auto)) {
    // Kept already, being written, or not this reader's to have
    // prepared: nothing to send it for.
    await forget(sha256);
    return true;
  }
  const pages = await read(paper || { file_path: `${sha256}.pdf` });
  let answer;
  try {
    answer = await prepare(sha256, pages);
  } catch (error) {
    // A paper with no text to read; the service stops waiting for it.
    if (error?.status === 422) return true;
    throw error;
  }
  return !(answer?.status === 'none' && !answer.can_prepare);
}

// Each waiting paper is tried once for as long as this page stays open.
const tried = new Set();
let sending = Promise.resolve();

/** Send the text of the papers this nook says wait for their aids. */
export function sendWantedAids(nook, send = sendOne) {
  const wanted = (nook?.aids?.wanted || []).filter((sha256) => !tried.has(sha256));
  if (!wanted.length) return sending;
  for (const sha256 of wanted) tried.add(sha256);
  const papers = new Map((nook.papers || []).map((paper) => [paper.sha256, paper]));
  sending = sending.then(async () => {
    for (const sha256 of wanted) {
      let more = true;
      // One paper that could not be read or sent does not hold up the rest.
      try { more = await send(sha256, papers.get(sha256)); } catch { /* tried again when the page is next loaded */ }
      if (!more) break;
    }
  });
  return sending;
}

/** After a paper is put in a project: send its text if the project asked for its aids. */
export function sendProjectAids(answer, sha256, send = sendOne) {
  if (!answer?.aids_wanted) return sending;
  return sendWantedAids({ aids: { wanted: [sha256] }, papers: [] }, send);
}
