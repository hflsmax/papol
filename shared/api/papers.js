import { appPath, backendPath } from '../appUrls.js';
import {
  discardNativeBlob, FIELD_VISIBILITY, importNativeSharedPaper, nativeBlobImport, nativeDataActive,
  nativeRepository, paperView, scheduleNativeSync, shelfView, newUuid,
} from '../nativeData.js';
import { inOfflineMode, runtimeFetch } from '../connectivity.js';
import { currentCredential } from '../credentials.js';
import { jsonRequest, request } from '../httpClient.js';
import { storeFile } from './files.js';
import { withAbortTimeout } from '../requestTimeout.js';
import { awaitJob } from './jobs.js';
import { planOfflineNookAddition } from '../nookTransition.js';
import { onServer } from './serverOperation.js';
import { mySharable } from './sharables.js';
import { startDig } from './projects.js';
import appLimits from '../appLimits.js';
import { paperName } from '../paperName.js';
import {
  forgetPendingPaperBlob, hasPendingPaperBlob, paperCopyUuid, rememberPaperIdentity,
  rememberPendingPaperBlob, setPaperCopyUuid,
} from './paperState.js';

// ---------- Papers ----------

// A paper is addressed by the name it goes by in a URL: the first half of
// the digest of its PDF. See shared/paperName.js.
export function paperHref(paper) {
  return appPath(`/paper/${paperName(paper.sha256)}`);
}

// Where a paper's PDF is fetched from: Papol's own route to the file,
// which the service names when it answers with the paper (`file_url`)
// and which is the same for a paper that came without one, read from the
// Mac's replica. The address alone fetches nothing: the file is handed
// to a reader who is signed in or who holds a share link to the paper,
// so every request for it carries `fileHeaders()`.
export function pdfHref(paper) {
  return backendPath(paper.file_url || `/uploads/${paper.file_path}`);
}

// The share link this window is reading by, when it is: the one way to a
// paper's file without an account (the viewer says so when a link opens
// it: viewer/src/source.js).
let readingShare = null;
export function readingByShare(code) {
  readingShare = code || null;
}

// What a request for a paper's file — its PDF, its better words, its
// reading aids — says of who is asking: the reader's session, as every
// request to the service does, and the share link being read, if any.
export function fileHeaders() {
  const token = currentCredential();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(readingShare ? { 'X-Papol-Share': readingShare } : {}),
  };
}

// The name a downloaded PDF is saved under: the paper's title, with the
// characters a file name cannot hold replaced, as the viewer names it. A
// copy with Papol's words in it (shared/ocrPdf.js) says so, so it and the
// original can lie in one folder.
export function pdfFileName(paper, { ocr = false } = {}) {
  const title = (paper.title || '').replace(/[\\/:*?"<>|]/g, '-').trim();
  return `${title || 'paper'}${ocr ? ' (Papol text)' : ''}.pdf`;
}

// A copy of a PDF's bytes handed to the user as a file under that name. The
// bytes are given rather than an address because a browser only honours a
// name for a file from the page's own origin, and the bucket is not that:
// its address opens in a tab instead. Papol macOS puts the file in Downloads.
export function savePdfBytes(bytes, paper, naming) {
  const href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = pdfFileName(paper, naming);
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

// Whether Papol offers a reader the paper's file to leave with.
// Whoever uploaded a PDF may ask that nobody download it (`can_download`
// false, set on the upload form and on the paper's own page), and then
// nobody is offered it, they included: it is the paper's, the same for
// every reader, and a paper read from the Mac's replica carries it too.
// It decides every place the file itself is handed over: the Download
// buttons, the copy with Papol's OCR in it, and the PDF's own address
// as a link.
export function mayDownloadPdf(paper) {
  return Boolean(paper) && paper.can_download !== false;
}

// What the service says about leaving with a paper's file, to this
// reader: `{ can_download, uploaded_by_me }`, or null when it
// cannot be asked.
export async function downloadSay(sha256) {
  if (inOfflineMode()) return null;
  try {
    return await withAbortTimeout((signal) => request(`/papers/${paperName(sha256)}/download`, { signal }), 8000);
  } catch {
    return null;
  }
}

// A scan's pages as Papol read them again (the Worker's papers/ocr.ts),
// when they are kept: the kept file, or null. Only asked; nothing is sent
// to be read. It is what a download asks, to offer the PDF with those
// words in it.
export async function keptOcr(sha256) {
  const asked = await withAbortTimeout((signal) => request(`/papers/${paperName(sha256)}/ocr`, { signal }), 8000);
  if (asked?.status !== 'ready') return null;
  const response = await runtimeFetch(backendPath(asked.url), { headers: fileHeaders() });
  if (!response.ok) throw new Error(`The words could not be fetched (${response.status})`);
  return response.json();
}

export async function listPapers() {
  const papers = await request('/papers');
  papers.forEach(rememberPaperIdentity);
  return papers;
}

// A PDF comes into Papol one way, from the upload form on the web and on
// the desktop and from the viewer's "Add to nook" alike, in three steps:
//
//   1. Keep: the bytes go where the paper will live — the bucket on the
//      web, the nook's own store on the desktop.
//   2. Send: the bytes go to the bucket and the server is told, with the
//      identifier the caller read off the first pages; it queues the job
//      that reads the PDF. The indexes are asked about that identifier
//      while the bytes go up, and when they know the paper no job is
//      queued. On the web keeping is sending. On the desktop sending
//      needs the network and the import does not: offline, or when the
//      send fails, the paper is kept all the same.
//   3. Read: the indexes' answer, or else the job, waited for; what it
//      found fills what the user has not typed.
//
// `uploadPaper` is the first two, `awaitPaperReading` the third. A send
// that failed is said as such, not as a PDF that could not be read: the
// one is a fault worth reporting, the other is only a paper nothing
// could be made of.

// The longest a reading is waited for. The PDF is on the server once the
// send answers, and the reading — the printed DOI, the bibliographic
// APIs, the title block — takes as long as it takes; after this long the
// wait gives up, and the paper page has a button that asks again.
export const PAPER_READING_TIMEOUT_MS = 2 * 60 * 1000;

// What a send carries: what the caller read off the PDF's first pages
// (shared/printed.js), given as a value or a promise of one, or nothing.
// Answers `{ identifier, titleBlock, scannedPages }`, any of them null:
// the last is a scan's pages, for Papol to have read by a better eye.
async function printedFor(printed) {
  let found = null;
  try {
    found = await printed;
  } catch {
    found = null;
  }
  const identifier = found?.arxiv_id ? { arxiv_id: found.arxiv_id } : found?.doi ? { doi: found.doi } : null;
  const scannedPages = Array.isArray(found?.scanned_pages) && found.scanned_pages.length ? found.scanned_pages : null;
  return { identifier, titleBlock: found?.title_block || null, scannedPages };
}

// How long the indexes are waited for once the bytes are in.
export const LOOKUP_GRACE_MS = 3000;

// What the indexes know of an identifier, asked while the bytes are
// still going up, with the title block for what they leave out (a
// preprint's venue): the form's fields, or null — none knows it, none could
// answer, or there was nothing to ask. Null leaves it to the job.
async function lookUp(identifier, name, titleBlock) {
  if (!identifier) return null;
  try {
    const known = await request('/papers/lookup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, uploaded_name: name, ...(titleBlock ? { title_block: titleBlock } : {}) }),
    });
    return known && typeof known.title === 'string' && known.doi ? known : null;
  } catch {
    return null;
  }
}

// Send a PDF: the bytes into the bucket (shared/api/files.js), then the
// server told they are in, with the identifier read off the file. The
// indexes are asked about that identifier the moment it is read, beside
// the PUT rather than after it; when they know the paper the send carries
// their DOI, the server queues nothing, and `reading` is what the job
// would have answered. Else it answers with the job that reads it:
// `{ job, file_path, sha256 }`. `onProgress` hears the hash and the PUT
// as storeFile reports them.
async function send(file, filename, identifier, onProgress) {
  // The server takes PDFs by their name; an opened file may have none.
  const name = /\.pdf$/i.test(filename || '') ? filename : `${filename || 'paper'}.pdf`;
  const found = printedFor(identifier);
  const looked = found.then((given) => lookUp(given.identifier, name, given.titleBlock));
  const stored = await storeFile('paper', file, { name, mime: 'application/pdf', onProgress });
  const { identifier: given, titleBlock, scannedPages } = await found;
  // Indexes still silent a moment after the bytes are in are left to the
  // job: the form opens now, and says it is reading, rather than after
  // every index's timeout in turn.
  let late;
  const known = await Promise.race([looked, new Promise((resolve) => { late = setTimeout(() => resolve(null), LOOKUP_GRACE_MS); })]);
  clearTimeout(late);
  const sent = await request('/papers/uploaded', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file_path: stored.file_path, uploaded_name: name, identifier: given,
      ...(titleBlock ? { title_block: titleBlock } : {}), ...(known ? { doi: known.doi } : {}),
      ...(scannedPages ? { scanned_pages: scannedPages } : {}),
    }),
  });
  if (!known) return sent;
  const { existing, ...upload } = sent;
  return { ...upload, reading: { ...known, file_path: sent.file_path, ...(existing ? { existing } : {}) } };
}

// Keep a PDF and send it to be read: steps 1 and 2 above. Answers
// `{ file_path, sha256, job }`, where `job` is the reading to await, or
// `{ file_path, sha256, job: null, reading }` when the indexes knew the
// paper by the time its bytes were in.
// On the desktop, where keeping does not depend on sending, a PDF that
// was not sent answers `job: null` and says why: `offline: true`, or
// `sendFailure`, the error the send ended in. On the web a failed send
// is a failed upload, and throws. `name` is the file name the server
// records, for a blob that has none of its own. `identifier` is what
// the caller read off the first pages (shared/printed.js), a value or a
// promise of one. `onProgress` hears the send as it goes.
export async function uploadPaper(file, { name = file?.name, identifier = null, onProgress } = {}) {
  if (!nativeDataActive()) {
    const sent = await send(file, name, identifier, onProgress);
    return { file_path: sent.file_path, sha256: sent.sha256, job: sent.job, ...(sent.reading ? { reading: sent.reading } : {}) };
  }
  const blob = await nativeBlobImport(file);
  rememberPendingPaperBlob(blob);
  const kept = { file_path: `${blob.sha256}.pdf`, sha256: blob.sha256, job: null };
  if (inOfflineMode()) return { ...kept, offline: true };
  try {
    const sent = await send(file, name, identifier, onProgress);
    return { ...kept, job: sent.job, ...(sent.reading ? { reading: sent.reading } : {}) };
  } catch (sendFailure) {
    return { ...kept, sendFailure };
  }
}

// What the PDF says about itself, once the server has read it: the job's
// fields — `doi, title, authors, journal, year`, and `existing` when
// Papol holds another version of the work — or null when there is no
// reading to have: the PDF was not sent, the job failed, or the wait was
// given up on (after `timeoutMs`) or ended by `signal`.
export async function awaitPaperReading(uploaded, { signal, timeoutMs = PAPER_READING_TIMEOUT_MS } = {}) {
  // The indexes answered while the PDF went up: there is nothing to wait for.
  if (uploaded?.reading) return uploaded.reading;
  if (!uploaded?.job) return null;
  try {
    return await withAbortTimeout((stop) => awaitJob(uploaded.job, { signal: stop }), timeoutMs, { signal });
  } catch {
    return null;
  }
}

export async function discardPaperImport(extractedData) {
  const sha256 = extractedData?.sha256;
  if (!nativeDataActive() || !sha256 || !hasPendingPaperBlob(sha256)) return;
  forgetPendingPaperBlob(sha256);
  await discardNativeBlob(sha256);
}

// Enrich a paper after the browser has read its PDF. `printed` is the title
// block already shown in the form (shared/printed.js), or a promise of it;
// the server asks the indexes by the paper's DOI and fills the rest from it.
// The server writes nothing for it, so `signal` ends the whole of it.
export async function reextractPaperMetadata(paperSha256, printed = null, { signal } = {}) {
  const { titleBlock } = await printedFor(printed);
  return onServer(
    () => request(`/papers/${paperName(paperSha256)}/extract-metadata`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title_block: titleBlock }),
      signal,
    }),
    { pull: false },
  );
}

// How long a paper just added waits for the nook to hear back what was
// said of it on the service.
const SAID_PULL_MS = 4000;

export async function createPaper(paperData) {
  const sha256 = paperData.sha256 || paperData.file_path?.replace(/\.pdf$/i, '');
  if (nativeDataActive() && hasPendingPaperBlob(sha256)) {
    const localShelves = await nativeRepository.shelves();
    let shelfUuid = paperData.shelf_uuid;
    const selectedShelf = localShelves.find((shelf) => shelf.uuid === shelfUuid);
    // The shelf chosen is the shelf it goes on, a public one too, as on
    // the web. Offline, putting a paper on display waits to be asked for
    // with the service in reach: it is kept on a private shelf.
    if (selectedShelf?.is_public && inOfflineMode()) {
      shelfUuid = localShelves.find((shelf) => !shelf.is_public)?.uuid ?? shelfUuid;
    }
    // The paper is the file: its name is read off the bytes, not invented.
    // Minting one here is what the service would have had to undo, and it
    // would refuse a paper named any other way.
    const copyUuid = newUuid();
    const changes = [
      {
        table: 'papers', uuid: sha256, operation: 'upsert',
        values: {
          doi: paperData.doi, title: paperData.title, authors: paperData.authors,
          journal: paperData.journal, year: paperData.year,
          file_path: `${sha256}.pdf`, sha256,
          // Its uploader's request that nobody download the file.
          ...(paperData.can_download === false ? { can_download: false } : {}),
        },
      },
      {
        table: 'copies', uuid: copyUuid, operation: 'upsert',
        values: {
          paper_sha256: sha256, shelf_uuid: shelfUuid,
          summary: paperData.summary,
        },
      },
    ];
    for (const tagUuid of paperData.tag_uuids || []) changes.push({
      table: 'copy_tags', uuid: newUuid(), operation: 'upsert',
      values: { copy_uuid: copyUuid, tag_uuid: tagUuid },
    });
    await nativeRepository.transact(changes);
    forgetPendingPaperBlob(sha256);
    setPaperCopyUuid(sha256, copyUuid);
    // A first thought is the reader's own dig on the paper, kept in the
    // replica with the paper and sent with it.
    const thought = paperData.initial_comment?.trim();
    if (thought) {
      try {
        await startDig(null, { paper: sha256 }, thought);
      } catch { /* best effort */ }
    }
    // Why it matters, and being one of its authors, are the service's to
    // keep (schema/sync_registry.json): said to it once the paper is in
    // the nook, as the paper's own page says them. The paper is added
    // whether or not they could be said; `unsaid` is the error when not.
    const said = {
      ...(paperData.thought?.trim() ? { thought: paperData.thought.trim() } : {}),
      ...(paperData.is_author ? { is_author: true } : {}),
    };
    let unsaid = null;
    if (Object.keys(said).length) {
      try {
        await updatePaper(sha256, said);
        // The replica hears of them on the pull that follows; the page
        // the paper opens on is given a moment to have them.
        let waited;
        await Promise.race([scheduleNativeSync(), new Promise((resolve) => { waited = setTimeout(resolve, SAID_PULL_MS); })]);
        clearTimeout(waited);
      } catch (failure) {
        unsaid = failure;
      }
    }
    const paper = paperView(await nativeRepository.paper(paperName(sha256)));
    return unsaid ? { ...paper, unsaid } : { ...paper, ...said };
  }
  // A paper the nook holds no file for (the version Papol already had,
  // taken over the upload): saved on the service, which is first told of
  // the shelf and tags it names, and read back into the nook after.
  return onServer(() => jsonRequest('/papers', 'POST', paperData));
}

// Whether this user has a link out on a paper read from the replica.
// Unknown is reported as none: offline there is no link to be managed —
// stopping one and making one both happen on the service — so not being able
// to ask is no reason to fail to open the paper.
async function liveLinkOn(uuid) {
  if (inOfflineMode()) return null;
  try {
    return (await mySharable(uuid))?.uuid ?? null;
  } catch {
    return null;
  }
}

export async function getPaper(name) {
  const uuid = paperName(name);
  if (nativeDataActive()) {
    // A nook paper is read from the replica: the server may not have it yet,
    // or may be out of reach.
    try {
      // A link out is a state of the paper, but the replica has no sharables
      // to answer with, so it is asked for beside the paper rather than after
      // it: one round trip alongside the local read costs the page nothing.
      // Whose upload it is, which decides who may withhold its file, is
      // the service's to say too, and is asked the same way.
      const [row, link, say] = await Promise.all([nativeRepository.paper(uuid), liveLinkOn(uuid), downloadSay(uuid)]);
      const paper = paperView(row);
      paper.sharable_uuid = link;
      // The replica's own word on the request stands: a paper uploaded
      // here a moment ago may not have reached the service.
      paper.uploaded_by_me = Boolean(say?.uploaded_by_me);
      // Keyed by the paper's own digest, which is what reads it back.
      setPaperCopyUuid(paper.sha256, paper.copy_uuid);
      return paper;
    } catch (error) {
      // A paper outside this nook, opened from the library, comes from the service.
      if (String(error?.message ?? error) !== 'Paper not found') throw error;
    }
  }
  const localNook = nativeDataActive() ? nativeRepository.nook() : null;
  const remotePaper = request(`/papers/${uuid}`);
  const [paperResult, nook] = await Promise.all([remotePaper, localNook]);
  const paper = rememberPaperIdentity(paperResult);
  if (nook) {
    const copy = nook.copies.find((candidate) => candidate.paper_sha256 === paper.sha256);
    if (copy) {
      Object.assign(paper, {
        copy_uuid: copy.uuid,
        shelf_uuid: copy.shelf_uuid,
        summary: copy.summary,
        thought: copy.thought,
        // On display is the shelf's answer, so the shelf is where it is
        // read from; a copy on no shelf has nothing standing behind it.
        is_public: nook.shelves.some((shelf) => shelf.uuid === copy.shelf_uuid && shelf.is_public),
        is_author: Boolean(copy.is_author),
        ...Object.fromEntries(FIELD_VISIBILITY.map((field) => [field, Boolean(copy[field])])),
        tags: nook.copy_tags.filter((link) => link.copy_uuid === copy.uuid)
          .map((link) => nook.tags.find((tag) => tag.uuid === link.tag_uuid)).filter(Boolean),
      });
      setPaperCopyUuid(paper.sha256, copy.uuid);
    }
  }
  return paper;
}

async function downloadNativePaperPdf(paper) {
  let response;
  try {
    // The file asks who is asking, as everything of the service's does.
    response = await runtimeFetch(pdfHref(paper), { headers: fileHeaders() });
  } catch (cause) {
    const failure = new Error(
      'The paper could not be downloaded. Check your connection and try again.',
      { cause },
    );
    failure.reportable = false;
    throw failure;
  }
  if (!response.ok) {
    const failure = new Error(
      `The paper could not be downloaded from the server (error ${response.status}). Try again later.`,
    );
    failure.reportable = false;
    throw failure;
  }
  const stored = await nativeBlobImport(await response.blob());
  if (stored.sha256 !== paper.sha256) {
    await discardNativeBlob(stored.sha256).catch(() => {});
    throw new Error('The downloaded PDF did not match the paper it was added as.');
  }
}

export async function addToNook(paper) {
  const paperSha256 = typeof paper === 'string' ? paper : paper?.sha256;
  if (!paperSha256) throw new Error('Paper not found');
  if (!nativeDataActive() || typeof paper === 'string') {
    return request(`/papers/${paperName(paperSha256)}/add-to-nook`, { method: 'POST' });
  }

  const shelves = await nativeRepository.shelves();
  const { copyUuid, change } = planOfflineNookAddition(paper, shelves, newUuid);
  await downloadNativePaperPdf(paper);
  await importNativeSharedPaper(paper);
  await nativeRepository.transact([change]);
  setPaperCopyUuid(paperSha256, copyUuid);
  return paperView(await nativeRepository.paper(paperName(paperSha256)));
}

async function localCopyUuid(uuid) {
  const remembered = paperCopyUuid(uuid);
  if (remembered) return remembered;
  if (!nativeDataActive()) return null;
  try {
    const paper = await nativeRepository.paper(paperName(uuid));
    setPaperCopyUuid(uuid, paper.copy_uuid);
    return paper.copy_uuid;
  } catch (error) {
    if (String(error?.message ?? error) === 'Paper not found') return null;
    throw error;
  }
}

export async function updatePaper(uuid, data) {
  const localFields = new Set([
    'summary', 'shelf_uuid', 'tag_uuids',
    'pinned', 'rating_liking', ...FIELD_VISIBILITY,
  ]);
  // The replica is written by column, and a copy keeps fondness in
  // `rating_liking`; the service is told `fondness`.
  const { fondness, ...others } = data;
  const columns = 'fondness' in data ? { ...others, rating_liking: fondness } : data;
  if (nativeDataActive() && Object.keys(columns).every((key) => localFields.has(key))) {
    const copyUuid = await localCopyUuid(uuid);
    if (!copyUuid) return rememberPaperIdentity(await onServer(() => jsonRequest(`/papers/${paperName(uuid)}`, 'PUT', data)));
    const values = { ...columns };
    const desiredTags = values.tag_uuids;
    delete values.tag_uuids;
    const changes = Object.keys(values).length ? [{
      table: 'copies', uuid: copyUuid, operation: 'upsert', values,
    }] : [];
    if (desiredTags) {
      const nook = await nativeRepository.nook();
      const desired = new Set(desiredTags);
      const current = (nook.copy_tags || []).filter((link) => link.copy_uuid === copyUuid);
      for (const link of current) {
        if (!desired.has(link.tag_uuid)) changes.push({
          table: 'copy_tags', uuid: link.uuid, operation: 'delete', values: {},
        });
        desired.delete(link.tag_uuid);
      }
      for (const tagUuid of desired) changes.push({
        table: 'copy_tags', uuid: newUuid(), operation: 'upsert',
        values: { copy_uuid: copyUuid, tag_uuid: tagUuid },
      });
    }
    if (!changes.length) return data;
    const receipt = await nativeRepository.transact(changes);
    return receipt.rows[0];
  }
  return rememberPaperIdentity(await onServer(() => jsonRequest(`/papers/${paperName(uuid)}`, 'PUT', data)));
}

export async function deletePaper(uuid) {
  const copyUuid = await localCopyUuid(uuid);
  if (nativeDataActive() && copyUuid) {
    return nativeRepository.transact([{
      table: 'copies', uuid: copyUuid, operation: 'delete', values: {},
    }]).then(() => ({ message: 'Paper removed from your nook' }));
  }
  return request(`/papers/${paperName(uuid)}`, { method: 'DELETE' });
}

export function createTag(name) {
  if (nativeDataActive()) {
    return nativeRepository.transact([{
      table: 'tags', uuid: newUuid(), operation: 'upsert', values: { name },
    }]).then((receipt) => receipt.rows[0]);
  }
  return jsonRequest('/tags', 'POST', { name });
}

export function listTags() {
  if (nativeDataActive()) return nativeRepository.tags();
  return request('/tags');
}

export function deleteTag(tagUuid) {
  if (nativeDataActive()) {
    return nativeRepository.transact([{
      table: 'tags', uuid: tagUuid,
      operation: 'delete', values: {},
    }]).then(() => null);
  }
  return request(`/tags/${tagUuid}`, { method: 'DELETE' });
}

// A paper's reading aids (the Worker's papers/aids.ts), for a paper a
// shelf asked them for: how they stand, the pages' text sent to have them
// written, and the word that there is nothing to send it for.
export function paperAids(sha256) {
  return request(`/papers/${paperName(sha256)}/aids`);
}

// Of these papers, the ones with reading aids kept: a list of papers
// asks, and lights the Read glyph of the rows that have them.
export function aidedPapers(sha256s) {
  return jsonRequest('/papers/aided', 'POST', { sha256s });
}

export function preparePaperAids(sha256, pages) {
  return jsonRequest(`/papers/${paperName(sha256)}/aids`, 'POST', { pages });
}

export function forgetWantedAids(sha256) {
  return request(`/papers/${paperName(sha256)}/aids/wanted`, { method: 'DELETE' });
}

export function listShelves() {
  if (nativeDataActive()) return nativeRepository.shelves().then((rows) => rows.map(shelfView));
  return request('/shelves');
}

export function createShelf(data) {
  if (nativeDataActive() && !data.is_public) {
    return nativeRepository.transact([{
      table: 'shelves', uuid: newUuid(), operation: 'upsert',
      values: { name: data.name, color: data.color, position: data.position || 0 },
    }]).then((receipt) => shelfView(receipt.rows[0]));
  }
  return onServer(() => jsonRequest('/shelves', 'POST', data));
}

// Whether a shelf asks for the reading aids of what is put on it
// (`aids_auto`) is the service's to keep, as its visibility is.
export function updateShelf(uuid, data) {
  if (nativeDataActive() && !('is_public' in data) && !('is_default' in data) && !('aids_auto' in data)) {
    return nativeRepository.transact([{
      table: 'shelves', uuid, operation: 'upsert', values: data,
    }]).then((receipt) => shelfView(receipt.rows[0]));
  }
  return onServer(() => jsonRequest(`/shelves/${uuid}`, 'PUT', data));
}

// Deleting moves the shelf's papers and boards to another shelf, which may
// publish or hide them, so it happens on the server.
export function deleteShelf(uuid) {
  return onServer(() => request(`/shelves/${uuid}`, { method: 'DELETE' }));
}
