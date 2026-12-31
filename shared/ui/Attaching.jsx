import React, { useEffect, useRef, useState } from 'react';
import { storeFile } from '../api/files.js';
import appLimits from '../appLimits.js';
import { backendPath } from '../appUrls.js';
import { formatBytes } from '../waiting.js';

/**
 * Pictures, videos and files attached to something being written: a thread, a
 * reply, a post in a dig (ThreadComposer.jsx), and a dig's own words as
 * they are written or reworded (Talk.jsx, Said.jsx). One way to attach,
 * so it is the same wherever words are written: from its buttons, by
 * pasting, or by dropping on the box. Each is uploaded as it is added, so
 * sending is quick and a file too large is refused at once.
 *
 * `noun` names what is being written, for what is said when it holds too
 * many; `setError` is told what went wrong. `held` are the files the
 * words carry already (as the service lists them), when they are being
 * reworded: each stays, by its uuid, until it is taken away.
 */

const FILE_MB = appLimits.files.board_file_mb;
const FILES_MAX = appLimits.counts.thread_files;
// What a browser draws in a page; the service says the same (threads.ts).
const PICTURE = /^image\/(png|jpeg|gif|webp)$/;
// A video a browser plays in a page, which may be larger than another file.
const VIDEO = /^video\/mp4$/;
const VIDEO_MB = appLimits.files.video_mb;

const icon = (paths) => <svg viewBox="0 0 24 24" aria-hidden="true">{paths}</svg>;

// Where something attached is fetched from: Papol's route for it, or
// the service's route for it.
export const fetched = (url) => (url.startsWith('/') ? backendPath(url) : url);

let nextKey = 1;

const carriesFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');

export function useAttaching({ noun = 'A thread', setError = () => {}, held = [], onPicked = null } = {}) {
  // { key, file, name, size, mime, picture, video, preview, state: 'storing' | 'stored' | 'failed', fraction, sha256, error }
  // One the words carry already has its `uuid`, and no bytes to send.
  const [files, setFiles] = useState(() => held.map((f) => ({
    key: nextKey++, uuid: f.uuid, name: f.name, size: f.size, mime: f.mime ?? null, picture: Boolean(f.is_picture), video: Boolean(f.is_video), preview: f.is_picture || f.is_video ? fetched(f.url) : null, state: 'stored',
  })));
  const [over, setOver] = useState(false);
  const picking = useRef(false); // the file chooser takes the focus away without the box being left
  const pickPicture = useRef(null);
  const pickFile = useRef(null);
  const live = useRef(new Map()); // key -> AbortController, for uploads under way

  // Previews are the browser's own addresses for the bytes; let them go.
  const previews = useRef(new Set());
  const forget = (entry) => {
    if (!previews.current.has(entry.preview)) return;
    URL.revokeObjectURL(entry.preview);
    previews.current.delete(entry.preview);
  };
  useEffect(() => () => {
    previews.current.forEach((url) => URL.revokeObjectURL(url));
    live.current.forEach((stop) => stop.abort());
  }, []);

  const patch = (key, change) => setFiles((now) => now.map((f) => (f.key === key ? { ...f, ...change } : f)));

  const attach = (picked) => {
    const list = [...picked];
    if (!list.length) return;
    setError(null);
    const room = FILES_MAX - files.length;
    if (list.length > room) setError(`${noun} takes at most ${FILES_MAX} files.`);
    const added = [];
    for (const file of list.slice(0, Math.max(0, room))) {
      const mime = (file.type || '').split(';')[0] || null;
      const picture = PICTURE.test(mime || '');
      const video = VIDEO.test(mime || '');
      const most = video ? VIDEO_MB : FILE_MB;
      if (file.size > most * 1024 * 1024) { setError(`${file.name} is larger than ${most} MB.`); continue; }
      if (!file.size) { setError(`${file.name} is empty.`); continue; }
      const preview = picture || video ? URL.createObjectURL(file) : null;
      if (preview) previews.current.add(preview);
      added.push({ key: nextKey++, file, name: file.name || (picture ? 'picture.png' : video ? 'video.mp4' : 'file'), size: file.size, mime, picture, video, preview, state: 'storing', fraction: 0 });
    }
    if (!added.length) return;
    setFiles((now) => [...now, ...added]);
    for (const entry of added) {
      const stop = new AbortController();
      live.current.set(entry.key, stop);
      storeFile('board_file', entry.file, {
        name: entry.name, mime: entry.mime, signal: stop.signal,
        onProgress: ({ phase, loaded, total }) => { if (phase === 'uploading' && total) patch(entry.key, { fraction: loaded / total }); },
      })
        .then(({ sha256 }) => patch(entry.key, { state: 'stored', sha256 }))
        .catch((err) => { if (!stop.signal.aborted) patch(entry.key, { state: 'failed', error: err?.message || String(err) }); })
        .finally(() => live.current.delete(entry.key));
    }
  };

  const detach = (entry) => {
    live.current.get(entry.key)?.abort();
    forget(entry);
    setFiles((now) => now.filter((f) => f.key !== entry.key));
  };

  // Everything let go: what was written is sent, or dropped.
  const clear = () => {
    live.current.forEach((stop) => stop.abort());
    files.forEach(forget);
    setFiles([]);
  };

  const choose = (input) => {
    picking.current = true;
    // The chooser closed, with files or without: the box has the caret again.
    window.addEventListener('focus', () => { picking.current = false; onPicked?.(); }, { once: true });
    input.current?.click();
  };

  // Files pasted or dropped are attached; words pasted are left to the box.
  const pasted = (event) => {
    const got = [...(event.clipboardData?.files ?? [])];
    if (got.length) { event.preventDefault(); attach(got); }
  };
  // What the box itself takes, so a file dropped anywhere on it is attached.
  const drop = {
    onDragOver: (event) => { if (carriesFiles(event)) { event.preventDefault(); event.stopPropagation(); setOver(true); } },
    onDragLeave: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(false); },
    onDrop: (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      setOver(false);
      attach(event.dataTransfer.files);
    },
  };

  const storing = files.some((f) => f.state === 'storing');
  const failed = files.some((f) => f.state === 'failed');
  return {
    files, attach, detach, clear, choose, pasted, drop, over, picking, pickPicture, pickFile,
    storing, failed, full: files.length >= FILES_MAX,
    // Whether what is attached is other than what the words carried.
    changed: files.length !== held.length || files.some((f, at) => f.uuid !== held[at].uuid),
    // What is sent with the words: one carried already by its uuid, a new
    // one by its digest, as it was uploaded.
    sent: () => files.filter((f) => f.state === 'stored').map((f) => (f.uuid ? { uuid: f.uuid } : { sha256: f.sha256, name: f.name, mime: f.mime, size: f.size })),
  };
}

// What is attached so far, under the words: the pictures and videos as
// thumbnails, the files by name, each with how far its upload is and a way to take
// it away.
export function AttachedDraft({ attaching }) {
  const { files, detach } = attaching;
  if (!files.length) return null;
  const pictures = files.filter((f) => f.picture || f.video);
  const others = files.filter((f) => !f.picture && !f.video);
  return (
    <div className="thread-composer-files">
      {pictures.length > 0 && (
        <ul className="thread-composer-pictures" aria-label="Pictures and videos attached">
          {pictures.map((f) => (
            <li key={f.key} className={`is-${f.state}${f.video ? ' is-video' : ''}`} title={f.error || f.name}>
              {f.video ? <video src={`${f.preview}#t=0.001`} aria-label={f.name} muted playsInline preload="metadata" /> : <img src={f.preview} alt={f.name} />}
              {f.state === 'storing' && <span className="thread-composer-bar" aria-hidden="true"><span style={{ width: `${Math.round(f.fraction * 100)}%` }} /></span>}
              <button type="button" className="thread-composer-remove" aria-label={`Remove ${f.name}`} title="Remove" onClick={() => detach(f)}>×</button>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="thread-composer-attached" aria-label="Files attached">
          {others.map((f) => (
            <li key={f.key} className={`is-${f.state}`} title={f.error || f.name}>
              <FileGlyph />
              <span className="thread-composer-name">{f.name}</span>
              <span className="thread-composer-size">
                {f.state === 'failed' ? 'Not uploaded' : f.state === 'storing' ? `${Math.round(f.fraction * 100)}%` : formatBytes(f.size)}
              </span>
              <button type="button" className="thread-composer-remove" aria-label={`Remove ${f.name}`} title="Remove" onClick={() => detach(f)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// The buttons that attach, and the choosers they open: one for pictures
// and videos and one for files, on a bar (`gap` sets the first apart from what
// stands before it there). With `filesOnly` there is the one for files
// alone, which takes pictures as it takes anything: a dig's own box.
export function AttachTools({ attaching, gap = false, filesOnly = false }) {
  const { attach, choose, full, pickPicture, pickFile } = attaching;
  return (
    <>
      {!filesOnly && (
        <button type="button" className={`thread-composer-tool${gap ? ' has-gap' : ''}`} aria-label="Attach pictures or videos" title="Attach pictures or videos" disabled={full} onClick={() => choose(pickPicture)}>
          {icon(<><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 4" /></>)}
        </button>
      )}
      <button type="button" className="thread-composer-tool" aria-label="Attach files" title={`Attach files, up to ${FILE_MB} MB each`} disabled={full} onClick={() => choose(pickFile)}>
        {icon(<path d="m19.5 11.5-7.3 7.300a4.2 4.2 0 0 1-6-6l7.6-7.600a2.8 2.8 0 0 1 4 4l-7.5 7.500a1.4 1.4 0 0 1-2-2l6.8-6.8" />)}
      </button>
      {!filesOnly && (
        <input ref={pickPicture} type="file" accept="image/png,image/jpeg,image/gif,image/webp,video/mp4" multiple hidden onChange={(event) => { attach(event.target.files); event.target.value = ''; }} />
      )}
      <input ref={pickFile} type="file" multiple hidden onChange={(event) => { attach(event.target.files); event.target.value = ''; }} />
    </>
  );
}

export function FileGlyph() {
  return icon(<><path d="M13.5 3.500H7a1.5 1.5 0 0 0-1.5 1.500v14A1.5 1.5 0 0 0 7 20.500h10a1.5 1.5 0 0 0 1.5-1.500V8.500z" /><path d="M13.5 3.500v5h5" /></>);
}
