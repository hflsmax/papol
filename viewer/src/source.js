import { IS_DESKTOP } from '../../shared/appEnvironment.js';
import { nativeDataActive } from '../../shared/nativeData.js';
import { addSharedToNook, readSharable, sharedInNook } from '../../shared/api/sharables.js';
import { anchorsIn } from './annotationKinds.js';
import { appPath } from './base.js';
import { projectPaperPath } from '../../shared/appUrls.js';
import { paperName } from '../../shared/paperName.js';
import { addToNook as addPaperToNook, readingByShare } from '../../shared/api/papers.js';
import {
  getPaperByPdf, getPaperLink, getPaperAnchors, getNookPaperByPdf, addOpenedFileToNook,
  lookUpViewerReference, getViewerPaperInfo,
  listAnnotations, createAnnotation, updateAnnotation, deleteAnnotation, restoreAnnotation,
  listTerms, defineTerm, removeTerm, startThread, readingAids,
  getToken, getReader,
} from './api.js';
import { listProjectAnnotations, personalDigsOn } from '../../shared/api/projects.js';
import { projectParam } from './project.js';

/**
 * Where this document and its annotations come from — decided once, from the URL,
 * so nothing below has to care which it is.
 *
 *   ?pdf=<sha256>          an exact PDF in the user's nook: annotations live in Papol;
 *                          for a user who does not keep it, the same on the web,
 *                          with the nook still on offer (unkeptSource); for a
 *                          visitor, the PDF alone, as a lean link
 *   &project=<uuid>        the same, with one of the user's projects on: every
 *                          member's annotations on the pages (project.js)
 *   ?pdf=<sha256>&file=1   a PDF opened from the file system in Papol macOS
 *   ?share=<code>          someone's reading of a PDF, handed over by link
 *
 * A nook source exposes the annotation interfaces, and knows the lean source
 * to fall back to when the paper turns out not to be this user's. A file source
 * intentionally omits them; if its bytes already belong to a nook paper, the
 * viewer hands the window over to that canonical source. A shared source
 * declares itself read-only: its annotations are someone else's.
 */
export function resolveSource() {
  const params = new URLSearchParams(window.location.search);
  // A code's case is part of it, so it is read exactly as written.
  const share = params.get('share') || '';
  const linked = /^[0-9A-Za-z]{10}$/.test(share);
  const pdf = (params.get('pdf') || '').toLowerCase();
  const named = /^[0-9a-f]{64}$/.test(pdf);
  // A link is the whole permission, so it is answered before anything else
  // and without a hash: the sharable says which PDF it opens. A link to
  // the paper alone names the PDF as well (sharableTarget): a user reads
  // it at the paper's own address, as theirs, and a visitor by the link.
  if (linked && !(named && signedIn())) return sharedSource(share);
  if (!named) return null;
  if (IS_DESKTOP && params.get('file') === '1') return openedFileSource(pdf, params.get('name'));
  // A user who does not keep this PDF reads the paper alone, as a lean
  // link opens it. A visitor reads nothing by the digest: a paper's file
  // is handed to a reader who is signed in, or to one who holds a share
  // link (above), so a visitor here is asked to sign in.
  const source = apiSource(pdf, undefined, undefined, projectParam());
  if (!signedIn()) delete source.leanFallback;
  return source;
}

export function nookViewerHref(href = window.location.href) {
  const nookUrl = new URL(href);
  for (const key of [
    'file', 'name', 'opened_at_ms', 'native_read_ms', 'native_hash_ms',
  ]) nookUrl.searchParams.delete(key);
  return nookUrl.href;
}

export function handoffOpenedFileToNookViewer(
  nookPaper,
  href = window.location.href,
  replace = (nextHref) => window.location.replace(nextHref),
) {
  if (!nookPaper) return false;
  replace(nookViewerHref(href));
  return true;
}

function apiSource(
  pdfHash,
  loadPaper = () => getPaperByPdf(pdfHash),
  loadPaperAnchors = (paper) => getPaperAnchors(paper),
  project = null,
) {
  let paperReady = null;
  const paper = () => {
    if (!paperReady) paperReady = loadPaper();
    return paperReady;
  };
  const source = {
    homeHref: appPath('/'),
    // The desktop blob store is content-addressed, so the viewer can begin
    // reading these bytes before this source's paper metadata query returns.
    pdfHash,
    requiresSignIn: true,
    // What this URL opens for someone who turns out not to keep the paper:
    // the paper alone, as a lean link opens it, rather than a refusal.
    // A project paper someone else added keeps the project on: its members'
    // marks and digs are the project's to show, kept in a nook or not.
    // `signedInUser` says the service knew the reader and that they do not
    // keep the paper: on the web they still write on it (unkeptSource).
    leanFallback: (signedInUser = false) => (signedInUser && !IS_DESKTOP
      ? unkeptSource(pdfHash, project)
      : paperLinkSource(pdfHash, undefined, project)),
    async load() {
      const loaded = await paper();
      source.homeHref = project
        ? projectPaperPath(project, paperName(loaded.sha256))
        : appPath(`/paper/${paperName(loaded.sha256)}`);
      return { doc: loaded, anchors: [] };
    },
    async loadAnchors() {
      const loaded = await paper();
      return anchorsIn(await loadPaperAnchors(loaded));
    },
    // One interface for every kind of annotation. A caller says which kind it is
    // making and what its geometry is; nothing else differs between them.
    // A paper is its PDF, so the digest in the URL already names the paper:
    // nothing here waits on the metadata query for a second copy of the name.
    annotations: {
      list: (kind) => listAnnotations(pdfHash, { kind }),
      create: (annotation) => createAnnotation(pdfHash, annotation),
      update: (uuid, changes) => updateAnnotation(uuid, changes),
      remove: (uuid) => deleteAnnotation(uuid),
      restore: (uuid, was) => restoreAnnotation(uuid, was),
    },
    // The terms the reader defined in this paper: theirs, on a paper they
    // keep, so only this source has them.
    terms: {
      list: () => listTerms(pdfHash),
      define: (term) => defineTerm(pdfHash, term),
      remove: (uuid) => removeTerm(uuid),
    },
    // The paper's reading aids: word glosses and context cards, written
    // once for the paper and anyone's who reads it (readingAids.js).
    aids: readingAids(pdfHash),
    // The Lounge, as a place to send what is selected here: a paper Papol
    // holds, read by someone signed in.
    threads: {
      start: (thread) => startThread(pdfHash, thread),
    },
    // The project on, if one is: its name and members, and what every
    // member left on this paper. Read from the service, as projects always
    // are; the reader's own annotations still come from the list above,
    // which on the Mac is the replica, and are told from the others' by
    // who wrote them.
    project,
    loadProject: project ? () => listProjectAnnotations(project, pdfHash) : null,
    // With no project on, the digs on these pages are the reader's own
    // (personal digs): the same pins and margin, nobody else's.
    loadPersonalDigs: project ? null : async () => {
      const [read, me] = await Promise.all([personalDigsOn(pdfHash), getReader()]);
      return { ...read, me };
    },
  };
  return source;
}

// A paper Papol holds, read on the web by a user who does not keep it:
// a friend's paper, or one opened from the Lounge. Nobody needs a paper in
// their nook to dig it, so this is the nook source in all but three
// things: the paper comes as a lean link gives it, there are no defined
// terms (they belong to a copy), and the bar still offers the nook. The
// Mac keeps annotations in a replica that holds only the nook's papers,
// so there such a paper stays a lean link.
function unkeptSource(pdfHash, project) {
  const source = apiSource(
    pdfHash,
    async () => (await getPaperLink(pdfHash)).paper,
    () => listAnnotations(pdfHash, { kind: 'anchor' }),
    project,
  );
  delete source.leanFallback;
  delete source.terms;
  // Nothing of theirs to show in a nook yet, only the chance to keep it.
  source.loadNookPaper = async () => null;
  source.addToNook = () => addPaperToNook(pdfHash);
  return source;
}

// Someone with an account here, however they proved it: a session on the
// web, a signed-in account on the desktop. A link reads without either.
export function signedIn() {
  return nativeDataActive() || Boolean(getToken());
}

// Someone else's reading, opened by link. Everything about it is settled by
// one request: which PDF, whose annotations, and what they say. The interfaces it
// exposes are the reading half of the ones a nook source exposes — list, and
// no more — so the parts of the viewer that write have nothing to call.
function sharedSource(shareUuid, load = () => readSharable(shareUuid)) {
  // The link is what the paper's file is asked for by, too.
  readingByShare(shareUuid);
  let readingReady = null;
  const reading = () => {
    if (!readingReady) readingReady = load();
    return readingReady;
  };
  return { aids: keptAids(async () => (await reading()).paper.sha256), ...linkSource({
    load: reading,
    // Whether this visitor already keeps the paper, so the bar can offer
    // their own copy instead of a second one. Never asked of someone with
    // no account: there is no nook to ask about, and the link reads either
    // way.
    async loadNookPaper() {
      if (!signedIn()) return null;
      try {
        return await sharedInNook(shareUuid);
      } catch {
        // Not knowing is the same as not having it: the offer becomes "add",
        // and adding says so plainly if the paper is already there.
        return null;
      }
    },
    addToNook: () => addSharedToNook(shareUuid),
    // What the PDF cites belongs to the file, so a shared reading carries
    // its bibliography — read through the link, which is the only
    // permission whoever is holding it has.
    references: {
      lookUp: (paperSha256, reference) => lookUpViewerReference(paperSha256, reference, shareUuid),
    },
    info: (reading) => getViewerPaperInfo(reading.paper.sha256, shareUuid),
  }) };
}

// The reading aids of a paper opened by a share link, where they are kept
// already: the link says which paper only once it is read, and it hands
// over what the paper has, so nothing is offered to be prepared from it.
export function keptAids(sha256, aidsOf = readingAids) {
  let aidsReady = null;
  const aids = () => {
    if (!aidsReady) aidsReady = sha256().then(aidsOf);
    return aidsReady;
  };
  return {
    ask: async () => {
      const asked = await (await aids()).ask();
      return asked?.status === 'ready' ? asked : null;
    },
    fetch: async (url) => (await aids()).fetch(url),
  };
}

// The paper a viewer URL names by its digest, for someone who does not keep
// it: what a lean link opens, because the digest is one. Nobody's reading,
// so nothing is attributed; the references and the paper's card need no
// link to be read, so the viewer's own lookups serve them.
export function paperLinkSource(pdfHash, load = () => getPaperLink(pdfHash), project = null) {
  return { aids: readingAids(pdfHash), ...linkSource({
    load,
    project,
    // Its way home is the project's page for the paper, as for a reader who keeps it.
    homeHref: project ? projectPaperPath(project, paperName(pdfHash)) : null,
    loadProject: project ? () => listProjectAnnotations(project, pdfHash) : null,
    // Only a user who does not keep it gets here, or a visitor, who keeps
    // nothing: there is no copy to offer, only the chance to make one.
    loadNookPaper: async () => null,
    addToNook: () => addPaperToNook(pdfHash),
  }) };
}

// What every source opened by link has in common: one request settles the
// PDF and whose annotations are on it, and the interfaces it exposes are the
// reading half of a nook source's.
function linkSource({ load, loadNookPaper, addToNook, references, info, project = null, loadProject = null, homeHref = null }) {
  let readingReady = null;
  const reading = () => {
    if (!readingReady) readingReady = load();
    return readingReady;
  };
  // A reading's marks are its sharer's, and say so, as another member's
  // do with a project on: whoever reads by the link picks one out to read
  // what is written there, and changes nothing.
  let markedReady = null;
  const marked = () => {
    if (!markedReady) {
      markedReady = reading().then((shared) => (shared.user
        ? { ...shared, annotations: shared.annotations.map((row) => ({ ...row, theirs: true, user: shared.user })) }
        : shared));
    }
    return markedReady;
  };
  return {
    // Where the home button leads. A link hands over one reading of one
    // PDF, not a place in the Desk — and the Desk asks for an account
    // besides — so the way out names no paper and goes to Papol itself.
    homeHref: homeHref ?? appPath('/'),
    requiresSignIn: false,
    // Their annotations are theirs: whatever is already on these pages was put
    // there by the sharer and nothing in the viewer may change it.
    readOnly: true,
    // A visitor's own annotations are a different matter. The tools stay in the
    // bar, because a shared paper should read like any other PDF — and
    // reaching for one asks for the paper to be theirs first, which is the
    // honest price of writing on it.
    annotationsRequireNook: true,
    loadNookPaper,
    addToNook,
    // Their own copy of this PDF, once they have one. The link's own URL
    // would keep showing them the sharer's reading; what they asked for
    // was the paper as theirs, which is the ordinary nook viewer.
    nookHref: (nook) => (nook?.sha256
      ? appPath(`/viewer/?pdf=${nook.sha256}${project ? `&project=${project}` : ''}`)
      : null),
    async load() {
      const shared = await marked();
      return {
        doc: {
          ...shared.paper,
          // Whose reading this is, so the viewer can say so. It is the one
          // thing on the page that is about a person rather than a paper.
          shared_by: shared.user,
          // A lean link shares the paper and nothing of theirs, so it is
          // not a reading and must not be named as one.
          shared_kind: shared.kind,
        },
        anchors: anchorsIn(shared.annotations),
      };
    },
    annotations: {
      list: async (kind) => {
        const shared = await marked();
        return kind
          ? shared.annotations.filter((row) => row.kind === kind)
          : shared.annotations;
      },
    },
    // What the sharer wrote at their marks: their digs on them, each whole
    // as a card reads it, to be read and nothing else. A link to the paper
    // alone carries none.
    loadReadingDigs: async () => (await reading()).digs ?? [],
    references,
    info: info ? async () => info(await reading()) : undefined,
    // A project paper opened by a member who does not keep it: the project
    // is still on, as it is for a member who does (apiSource).
    ...(project ? { project, loadProject } : {}),
  };
}

// A file-system document is deliberately ephemeral. Opening a file never
// reads or writes annotations by itself. An exact match in the user's nook
// moves the window onto the ordinary nook URL, where its saved paper state is
// loaded; a new file stays ephemeral until the user adds it.
function openedFileSource(pdfHash, name) {
  const title = name || 'Untitled PDF';
  const params = new URLSearchParams(window.location.search);
  const measured = (key) => {
    const value = Number(params.get(key));
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  // Enough identity to begin reading the bytes immediately. No paper state
  // needs to be consulted before showing page one.
  const initialPaper = {
    title, sha256: pdfHash, opened_file: true,
  };

  const source = {
    homeHref: appPath('/'),
    requiresSignIn: false,
    openedFile: true,
    // The same pair a shared paper carries, and for the same reason. Nothing
    // on these pages is this user's to change — vacuously so, an opened
    // file having no annotations on it at all — and any annotation they make needs a
    // nook to go into. One reading of a PDF that is not yet yours, whether
    // it came from a link or from the file system.
    readOnly: true,
    annotationsRequireNook: true,
    initialPaper,
    openingTimings: {
      openedAtMs: measured('opened_at_ms'),
      nativeReadMs: measured('native_read_ms'),
      nativeHashMs: measured('native_hash_ms'),
    },
    async load() {
      return { doc: initialPaper, anchors: [] };
    },
    async loadNookPaper() {
      const nookPaper = await getNookPaperByPdf(pdfHash);
      return nookPaper
        ? { ...nookPaper, sha256: pdfHash, opened_file: true }
        : null;
    },
    // Public metadata lookup would send the hash to Papol. The membership
    // check stays entirely inside the signed-in user's local replica.
    info: () => Promise.resolve({}),
    async addToNook({ onProgress, identifier } = {}) {
      return addOpenedFileToNook({
        sha256: pdfHash, name: title, identifier, anchors: [], ink: [], clips: [], onProgress,
      });
    },
  };
  return source;
}

export { getToken };
