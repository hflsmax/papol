import React, { useEffect, useState, useRef } from 'react';
import { Progress, Working } from '../../../shared/ui/Waiting.js';
import { holdFullBar } from '../../../shared/waiting.js';
import { uploadProgressView } from '../../../shared/api/files.js';
import {
  awaitPaperReading, createPaper, discardPaperImport, listShelves, listTags, uploadPaper,
} from '../../../shared/api/papers.js';
import TagPicker from './TagPicker';
import { nativeDataActive } from '../../../shared/nativeData.js';
import { isPdfFile } from '../../../shared/fileDrop.js';
import { openShelf, startingShelf } from '../openShelf.js';
import appLimits from '../../../shared/appLimits.js';
import { isReportableUploadError } from '../../../shared/uploadError.js';
import { readIdentifier } from '../pdfIdentifier.js';
import { droppedFolder, severalPdfs } from '../agentFolder.js';
import {
  READ_FIELDS, fillUnedited, knownVersionLine, publishedVersion, refillUnedited, reviewFields, savedFile, titleFromFilename,
} from '../uploadReview';
import { Select } from '../../../shared/ui/Select';
import { confirmNoDownload } from '../../../shared/pdfCopy.js';
import { FORBID_DOWNLOAD_TIP, setFeatureState } from '../../../shared/featureStates.js';
import ForbidDownloadTip from './ForbidDownloadTip';

// The upload is a bar in the drop zone (docs/waiting.md), over the hash
// and the bytes going up. The form opens the moment the upload has
// answered, on the title the filename gives, and the reading of the PDF
// goes on beside it: the spinner while it is read, the fields it read
// filled in when it is done, a quiet line when it could not be. The user
// types and saves without waiting for any of it; a save or a cancel
// while the reading is still on simply stops listening for it.
export default function PaperUpload({
  onPaperCreated, onReviewChange = () => {}, compact = false,
  incomingFile = null, onIncomingFileHandled = () => {}, onReportableError, onAddFolder = null,
  // A button in place of the drop box, where the window itself takes drops.
  trigger = false,
}) {
  const localImport = nativeDataActive();
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // The upload as storeFile reports it, while a file is going up.
  const [uploadProgress, setUploadProgress] = useState(null);
  // 'reading' while the PDF is read, 'unread' when it could not be, null otherwise.
  const [reading, setReading] = useState(null);
  const [error, setError] = useState(null);
  const [extractedData, setExtractedData] = useState(null);
  // The version Papol already holds of this work, when the reading found
  // one, and whether the save takes it (the default) or keeps this PDF.
  const [known, setKnown] = useState(null);
  const [useKnown, setUseKnown] = useState(true);
  // The reading, when it matched the PDF to its published version. The
  // form opens on what the PDF prints (`as_printed`); a button fills it
  // with the published paper's details.
  const [published, setPublished] = useState(null);
  const [formData, setFormData] = useState({});
  const [availableTags, setAvailableTags] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [selectedTags, setSelectedTags] = useState([]);
  // Counts the ticks of "Forbid download", so its tip looks again and goes.
  const [tipTold, setTipTold] = useState(0);
  const fileInputRef = useRef(null);
  // The trigger's two ways in: PDF files, or a folder.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const away = (event) => { if (!menuRef.current?.contains(event.target)) setMenuOpen(false); };
    const escape = (event) => { if (event.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', escape); };
  }, [menuOpen]);
  const handledIncomingFile = useRef(null);
  // The fields the user has typed in since the form opened: the reading
  // leaves those alone.
  const editedFields = useRef(new Set());
  // Ends the wait for the reading, not the reading.
  const readingWait = useRef(null);
  const extractedDataRef = useRef(null);

  const showError = (failure, area) => {
    setError(failure?.message || String(failure));
    if (isReportableUploadError(failure)) onReportableError?.(failure, area);
  };

  const stopReading = () => {
    readingWait.current?.abort();
    readingWait.current = null;
  };

  extractedDataRef.current = extractedData;
  useEffect(() => () => {
    stopReading();
    if (extractedDataRef.current) discardPaperImport(extractedDataRef.current).catch(() => {});
  }, []);

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  // A folder, or several PDFs, go to the batch's review (FolderImport)
  // where there is one to go to; where there is not, a folder is left to
  // the window (App.jsx), which opens one.
  const handleDrop = (e) => {
    setIsDragging(false);
    const folder = droppedFolder(e.dataTransfer);
    if (folder && !onAddFolder) return;
    e.preventDefault();
    if (folder) {
      onAddFolder({ entry: folder });
      return;
    }
    const several = severalPdfs(e.dataTransfer.files);
    if (several.length && onAddFolder) {
      onAddFolder({ files: several });
      return;
    }
    const file = e.dataTransfer.files[0];
    if (e.dataTransfer.files.length > 1) {
      setError('Import one PDF at a time.');
    } else if (isPdfFile(file)) {
      handleFile(file);
    } else {
      setError('Papol’s library only supports PDF files.');
    }
  };

  const handleFileSelect = (e) => {
    const chosen = Array.from(e.target.files || []);
    const file = chosen[0];
    // Let the same file be selected again after a failed import.
    e.target.value = '';
    const several = severalPdfs(chosen);
    if (several.length && onAddFolder) {
      onAddFolder({ files: several });
    } else if (file) {
      handleFile(file);
    }
  };

  // `shelf` is the shelf that was open when the file was dropped on the
  // window; a file chosen or dropped here takes the one open now.
  const handleFile = async (file, shelf = openShelf()) => {
    stopReading();
    setReading(null);
    setKnown(null);
    setUseKnown(true);
    setPublished(null);
    setIsLoading(true);
    setUploadProgress(null);
    setError(null);
    // Where the window takes drops, the page turns to the upload as soon
    // as there is a file: its bar first, then the form in the same place.
    if (trigger) onReviewChange(true);
    let opened = false;

    try {
      // The PDF's first pages are read for its DOI or arXiv id here, while
      // the bytes go up; the server starts its reading from what was found.
      const identifier = readIdentifier(file);
      // The bar is held full for a moment before the form takes its place.
      let fullAt = null;
      const onProgress = (progress) => {
        if (fullAt == null && progress.phase === 'stored') fullAt = Date.now();
        setUploadProgress(progress);
      };
      const [uploaded, tags, shelfData] = await Promise.all([uploadPaper(file, { identifier, onProgress }), listTags(), listShelves()]);
      if (fullAt != null) await holdFullBar(fullAt);
      setExtractedData(uploaded);
      opened = true;
      onReviewChange(true);
      setShelves(shelfData);
      setFormData({
        ...reviewFields({ title: titleFromFilename(file.name) }),
        thought: '',
        shelf_uuid: startingShelf(shelfData, shelf),
        is_author: false,
        can_download: true,
      });
      editedFields.current = new Set();
      setSelectedTags([]);
      setAvailableTags(tags);

      // Kept but not sent (the desktop only): there is no reading to wait
      // for, and why is said as it is. A send that failed is a fault, not
      // a PDF that could not be read, and is offered for a report.
      if (uploaded.offline || uploaded.sendFailure) {
        const failure = uploaded.sendFailure;
        setReading(uploaded.offline ? 'offline' : { unsent: failure.message || String(failure) });
        if (failure && isReportableUploadError(failure)) onReportableError?.(failure, 'sending a PDF to be read');
        return;
      }
      const settle = (read) => {
        const matched = publishedVersion(read) ? read : null;
        if (read) setFormData((current) => fillUnedited(current, editedFields.current, matched ? matched.as_printed : read));
        setKnown(read?.existing?.sha256 ? read.existing : null);
        setPublished(matched);
        setReading(read ? null : 'unread');
      };
      // The indexes knew the paper while it went up: the form opens filled.
      if (uploaded.reading) {
        settle(uploaded.reading);
        return;
      }
      const wait = new AbortController();
      readingWait.current = wait;
      setReading('reading');
      void awaitPaperReading(uploaded, { signal: wait.signal }).then((read) => {
        // Saved, cancelled, or replaced by another file: nobody is listening.
        if (wait.signal.aborted) return;
        readingWait.current = null;
        settle(read);
      });
    } catch (err) {
      if (trigger && !opened) onReviewChange(false);
      showError(err, 'importing a PDF');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!incomingFile || handledIncomingFile.current === incomingFile.uuid) return;
    handledIncomingFile.current = incomingFile.uuid;
    onIncomingFileHandled();
    if (isPdfFile(incomingFile.file)) handleFile(incomingFile.file, incomingFile.shelf);
    else setError('Papol’s library only supports PDF files.');
  }, [incomingFile]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (READ_FIELDS.includes(name)) editedFields.current.add(name);
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  // The published paper's details into every field the user has not typed in.
  const fillPublished = () => {
    setFormData((current) => refillUnedited(current, editedFields.current, published));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    // Saved as it stands: a reading still on its way is dropped, and the
    // paper page can ask for it again.
    stopReading();
    setReading(null);
    setIsLoading(true);
    setError(null);

    try {
      const authorsList = formData.authors
        .split(',')
        .map((a) => a.trim())
        .filter((a) => a);

      const paper = await createPaper({
        title: formData.title,
        authors: JSON.stringify(authorsList),
        journal: formData.journal || null,
        year: formData.year ? parseInt(formData.year) : null,
        doi: formData.doi || null,
        thought: formData.thought || null,
        ...savedFile(extractedData, known, useKnown),
        shelf_uuid: shelves.find((shelf) => String(shelf.uuid) === String(formData.shelf_uuid))?.uuid,
        is_author: !!formData.is_author,
        // The uploader's request that nobody download the file. Not
        // theirs to make of a version Papol held before them.
        can_download: (known && useKnown) || formData.can_download !== false,
        tag_uuids: selectedTags.map((tag) => tag.uuid),
      });

      // The known version was taken over a PDF the nook had stored: that
      // one has nothing standing behind it now.
      if (known && useKnown) await discardPaperImport(extractedData).catch(() => {});
      setExtractedData(null);
      setKnown(null);
      setPublished(null);
      setFormData({});
      setSelectedTags([]);
      onReviewChange(false);
      onPaperCreated(paper);
    } catch (err) {
      showError(err, 'saving an imported PDF');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancel = async () => {
    stopReading();
    setReading(null);
    await discardPaperImport(extractedData).catch(() => {});
    setExtractedData(null);
    setKnown(null);
    setPublished(null);
    setFormData({});
    setSelectedTags([]);
    setError(null);
    onReviewChange(false);
  };

  if (extractedData) {
    return (
      <>
      <div className="panel paper-form">
        <div className="paper-metadata-heading">
          <h3>Paper Metadata</h3>
        </div>
        {reading === 'reading' && (
          <div className="metadata-reading">
            <Working label="Extracting…" />
            {/* Ends the wait only: the form stays open with what is in it. */}
            <button type="button" className="link-button" onClick={() => { stopReading(); setReading(null); }}>
              Cancel extraction
            </button>
          </div>
        )}
        {reading === 'unread' && (
          <p className="metadata-reading" role="status">
            Papol could not read the PDF; fill in the details.
          </p>
        )}
        {reading === 'offline' && (
          <p className="metadata-reading" role="status">
            Offline, so the PDF was not read; fill in the details.
          </p>
        )}
        {reading?.unsent && (
          <p className="metadata-reading" role="status">
            Papol could not send the PDF to be read ({reading.unsent}); fill in the details.
          </p>
        )}
        {known && (
          <div className="metadata-reading known-version" role="status">
            <span>{knownVersionLine({ existing: known })}</span>
            <label className="checkbox-row inline">
              <input type="radio" name="known_version" checked={useKnown} onChange={() => setUseKnown(true)} />
              <span>Use that version</span>
            </label>
            <label className="checkbox-row inline">
              <input type="radio" name="known_version" checked={!useKnown} onChange={() => setUseKnown(false)} />
              <span>Keep this version</span>
            </label>
          </div>
        )}
        {published && (
          <div className="metadata-reading published-version" role="status">
            <span>
              This paper was published in{' '}
              <a href={publishedVersion(published).href} target="_blank" rel="noreferrer">{publishedVersion(published).where}</a>
            </span>
            <button type="button" className="published-fill" onClick={fillPublished}>Use published details</button>
          </div>
        )}
        {error && <div className="error" role="alert">{error}</div>}
        <form className="upload-review-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="upload-paper-title">Title <span aria-hidden="true">*</span></label>
            <input
              id="upload-paper-title"
              type="text"
              name="title"
              value={formData.title}
              onChange={handleInputChange}
              required
            />
          </div>

          <div className="form-group">
            <div className="field-label-row">
              <label htmlFor="upload-paper-authors">Authors (comma-separated)</label>
              {!localImport && <label
                className="checkbox-row inline"
                title="Marks your chip on this paper as an author"
              >
                <input
                  type="checkbox"
                  checked={!!formData.is_author}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, is_author: e.target.checked }))
                  }
                />
                <span>I am an author</span>
              </label>}
              {/* Whoever uploads a PDF may ask that nobody leave with
                  a copy of it, once and for good. Not asked of a version
                  Papol holds already, which is its first uploader's to say. */}
              {/* What the box is for is said under it once (ForbidDownloadTip);
                  ticking it is having been told. */}
              {!(known && useKnown) && <span className="no-download-anchor">
                <label className="checkbox-row inline no-download-check">
                  <input
                    type="checkbox"
                    checked={formData.can_download === false}
                    onChange={async (e) => {
                      // One-way once saved, so it is said before the box
                      // is ticked; unticking before saving costs nothing.
                      const wanted = e.target.checked;
                      if (wanted) {
                        setFeatureState(FORBID_DOWNLOAD_TIP, true);
                        setTipTold((n) => n + 1);
                      }
                      if (wanted && !(await confirmNoDownload())) return;
                      setFormData((prev) => ({ ...prev, can_download: !wanted }));
                    }}
                  />
                  <span>Forbid download</span>
                </label>
                <ForbidDownloadTip key={tipTold} />
              </span>}
            </div>
            <input
              id="upload-paper-authors"
              type="text"
              name="authors"
              value={formData.authors}
              onChange={handleInputChange}
              placeholder="John Doe, Jane Smith"
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="upload-paper-journal">Journal</label>
              <input
                id="upload-paper-journal"
                type="text"
                name="journal"
                value={formData.journal}
                onChange={handleInputChange}
              />
            </div>

            <div className="form-group">
              <label htmlFor="upload-paper-year">Year</label>
              <input
                id="upload-paper-year"
                type="number"
                name="year"
                value={formData.year}
                onChange={handleInputChange}
                min="1900"
                max="2100"
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="upload-paper-doi">DOI</label>
            <input
              id="upload-paper-doi"
              type="text"
              name="doi"
              value={formData.doi}
              onChange={handleInputChange}
              placeholder="10.1234/example"
            />
          </div>

          <div className="form-row upload-shelf-tags">
            <div className="form-group upload-private-field upload-shelf-field">
              <label htmlFor="upload-paper-shelf">Shelf</label>
              <div className="shelf-select upload-shelf-select">
                <Select
                  id="upload-paper-shelf" value={formData.shelf_uuid}
                  onChange={(value) => handleInputChange({ target: { name: 'shelf_uuid', value } })}
                  options={shelves.map((shelf) => ({ value: shelf.uuid, label: `${shelf.name} · ${shelf.is_public ? 'Public' : 'Private'}` }))}
                />
              </div>
            </div>

            <div className="form-group upload-private-field">
              <label htmlFor="upload-paper-tags">Private tags</label>
              <TagPicker
                id="upload-paper-tags"
                available={availableTags}
                onAvailableChange={setAvailableTags}
                selected={selectedTags}
                onSelectedChange={setSelectedTags}
                onError={(err) => showError(err, 'creating a tag for an imported PDF')}
              />
            </div>
          </div>

          {!localImport && <div className="form-group upload-public-field upload-public-thought">
            <label htmlFor="upload-paper-thought">Why it matters</label>
            <div className="upload-public-card">
              <input
                id="upload-paper-thought"
                type="text"
                name="thought"
                value={formData.thought}
                onChange={handleInputChange}
                maxLength={appLimits.text.paper_thought}
                placeholder="Your public one-line reason for keeping this paper"
              />
            </div>
          </div>}

          <div className="form-actions">
            <button type="button" onClick={handleCancel} disabled={isLoading}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={isLoading}>
              {isLoading ? 'Saving...' : 'Save Paper'}
            </button>
          </div>
        </form>
      </div>
      </>
    );
  }

  const picker = (
    <input
      type="file"
      ref={fileInputRef}
      onChange={handleFileSelect}
      accept=".pdf"
      multiple={Boolean(onAddFolder)}
      style={{ display: 'none' }}
    />
  );

  if (trigger && isLoading) {
    return (
      <div className="panel paper-form upload-going-up">
        <UploadWait progress={uploadProgress} />
      </div>
    );
  }

  if (trigger) {
    return (
      <div className="upload-section is-trigger" ref={menuRef}>
        {picker}
        <button
          type="button"
          className="primary"
          disabled={isLoading}
          aria-haspopup={onAddFolder ? 'menu' : undefined}
          aria-expanded={onAddFolder ? menuOpen : undefined}
          onClick={() => (onAddFolder ? setMenuOpen((open) => !open) : fileInputRef.current?.click())}
        >
          {isLoading ? 'Adding…' : 'Add'}
        </button>
        {menuOpen && (
          <div className="upload-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); fileInputRef.current?.click(); }}>PDF files</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onAddFolder(null); }}>A folder</button>
          </div>
        )}
        {error && <div className="error" role="alert">{error}</div>}
      </div>
    );
  }

  return (
    <div className={`upload-section${compact ? ' compact' : ''}`}>
      <div
        className={`dropzone ${isDragging ? 'dragging' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        {picker}
        {isLoading ? (
          <UploadWait progress={uploadProgress} />
        ) : (
          <>
            <p>
              {onAddFolder ? 'Drop PDFs or a folder here, or click to upload' : 'Drop a PDF here or click to upload'}
              {onAddFolder && <>
                {' '}
                <span className="add-folder">
                  ·{' '}
                  <button
                    type="button"
                    className="link-button add-folder-link"
                    onClick={(event) => { event.stopPropagation(); onAddFolder(null); }}
                  >
                    Add a folder
                  </button>
                </span>
              </>}
            </p>
            {!compact && <p className="hint">DOI will be extracted automatically</p>}
          </>
        )}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}

// The upload's wait, in the drop zone: one bar over the hash and the
// bytes going up, as storeFile reports them; the spinner before the first
// report, and on the desktop, whose store says nothing.
function UploadWait({ progress }) {
  const view = uploadProgressView(progress);
  if (!view) return <Working label="Uploading…" />;
  return <Progress fraction={view.fraction} label="Uploading" detail={view.detail} />;
}
