import React from 'react';

// A file held over a window that takes it, and what became of a drop it
// could not take (shared/fileDropStyles.js).
// `into` is 'project' while a project page takes the drop itself.
// Each says only what it takes, with no line under it.
export default function DeskFileDropFeedback({ state, message, opensViewer = false, folders = true, into = null }) {
  return <>
    {state && (
      <div className={`desk-file-drop-overlay${state === 'reject' ? ' reject' : ''}`} role="status">
        <div className="desk-file-drop-card">
          <strong>{state === 'reject'
            ? 'PDF files only'
            : into === 'project' ? 'Drop PDFs to add to this project'
            : opensViewer ? 'Drop PDF to open' : folders ? 'Drop PDFs or a folder' : 'Drop PDFs to import'}</strong>
        </div>
      </div>
    )}
    {message && <div className="desk-file-drop-notice" role="alert">{message}</div>}
  </>;
}
