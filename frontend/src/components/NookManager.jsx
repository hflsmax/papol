import React, { useState } from 'react';
import { createShelf, updateShelf, deleteShelf, createTag, deleteTag } from '../../../shared/api/papers.js';
import { colorProject } from '../../../shared/api/projects.js';
import { confirmAction } from '../../../shared/confirmAction';
import appLimits from '../../../shared/appLimits.js';
import { useModalDialog } from '../../../shared/useModalDialog.js';

// The focused editor for a user's shelves and private tags ("Shelf" in
// DESIGN.md). My nook opens it from its gear on the website, and Papol
// macOS from its sidebar.
export default function NookManager({ nook, setNook, onChanged, onClose, onTagDeleted }) {
  const [error, setError] = useState(null);
  const [newTagName, setNewTagName] = useState('');
  const dialogRef = useModalDialog(true, onClose);
  // Whether a shelf may ask for the reading aids of what is put on it:
  // only for someone Papol's admin chose to have aids prepared, and said
  // by the service (`aids` on their own nook), which keeps the choice.
  const shelvesAsk = Boolean(nook.aids?.shelves_may_ask);

  // Publishing and default changes need the server, so any of these can fail.
  const attempt = async (action) => {
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="modal-overlay shelf-manager-overlay" onMouseDown={() => onClose()}>
      <div ref={dialogRef} className={`modal-box shelf-manager${shelvesAsk ? ' shelves-ask-aids' : ''}`} role="dialog" aria-modal="true" aria-labelledby="shelf-manager-title" tabIndex="-1" onMouseDown={(event) => event.stopPropagation()}>
        <div className="shelf-manager-head">
          <h3 id="shelf-manager-title">Manage nook</h3>
          <button className="icon-button shelf-manager-close" onClick={() => onClose()} title="Close" aria-label="Close nook manager">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {error && <p className="nook-manager-error" role="alert">{error}</p>}
        <section className="nook-manager-section nook-manager-shelves" aria-labelledby="manage-shelves-title">
          <div className="nook-manager-section-head">
            <div>
              <h4 id="manage-shelves-title">Shelves</h4>
              <p>Up to five. New papers go on the default shelf.</p>
              {shelvesAsk && <p>With Prepare aids on, every paper added to the shelf from then on gets reading aids.</p>}
            </div>
            {nook.shelves.length < 5 && (
              <button type="button" className="shelf-add" onClick={() => {
                const colors = ['#b3923d', '#6b3f5e', '#35606b'];
                attempt(() => createShelf({ name: `Shelf ${nook.shelves.length + 1}`, color: colors[(nook.shelves.length - 2) % colors.length], is_public: false }));
              }}>Add shelf</button>
            )}
          </div>
          {/* What each column of the rows says; on a narrow screen the rows
              stack and each control wears its own label instead. */}
          <div className="shelf-manager-cols" aria-hidden="true">
            <span />
            <span>Shelf</span>
            <span>Visibility</span>
            <span>Default</span>
            {shelvesAsk && <span>Prepare aids</span>}
          </div>
        <div className="shelf-manager-list">
          {nook.shelves.map((shelf) => (
            <div className="shelf-manager-row" key={shelf.uuid}>
              <label className="shelf-color-control" title="Shelf color">
                <input
                  className="shelf-color-input"
                  type="color"
                  value={shelf.color}
                  aria-label={`Color for ${shelf.name}`}
                  onChange={(e) => attempt(() => updateShelf(shelf.uuid, { color: e.target.value }))}
                />
              </label>
              <div className="shelf-name-block">
                <input
                  className="shelf-name-input"
                  value={shelf.name}
                  aria-label="Shelf name"
                  onChange={(e) => setNook((current) => ({ ...current, shelves: current.shelves.map((item) => item.uuid === shelf.uuid ? { ...item, name: e.target.value } : item) }))}
                  onBlur={(e) => { if (e.target.value.trim()) attempt(() => updateShelf(shelf.uuid, { name: e.target.value.trim() })); }}
                />
                <span className="shelf-paper-count">{shelf.paper_count} {shelf.paper_count === 1 ? 'paper' : 'papers'} · {shelf.board_count} {shelf.board_count === 1 ? 'board' : 'boards'}</span>
              </div>
              <button
                className={`switch-toggle shelf-visibility-toggle ${shelf.is_public ? 'on' : 'off'}`}
                role="switch"
                aria-checked={shelf.is_public}
                aria-label={`${shelf.name} is ${shelf.is_public ? 'public' : 'private'}`}
                onClick={() => attempt(() => updateShelf(shelf.uuid, { is_public: !shelf.is_public }))}
              >
                <span className="switch">
                  <span className="switch-knob" />
                  <span className="switch-text">{shelf.is_public ? 'Public' : 'Private'}</span>
                </span>
              </button>
              <label className="shelf-default">
                <input
                  type="radio"
                  name="default-shelf"
                  checked={shelf.is_default}
                  aria-label={`${shelf.name} is the default shelf`}
                  onChange={() => { if (!shelf.is_default) attempt(() => updateShelf(shelf.uuid, { is_default: true })); }}
                />
                <span>Default</span>
              </label>
              {shelvesAsk && (
                <label className="shelf-aids" title="Prepare reading aids for every paper added to this shelf">
                  <input
                    type="checkbox"
                    checked={Boolean(shelf.aids_auto)}
                    aria-label={`Prepare reading aids for every paper added to ${shelf.name}`}
                    onChange={(e) => attempt(() => updateShelf(shelf.uuid, { aids_auto: e.target.checked }))}
                  />
                  <span>Prepare aids</span>
                </label>
              )}
              <button
                className="icon-button shelf-delete-button"
                title={`Delete ${shelf.name}`}
                aria-label={`Delete shelf ${shelf.name}`}
                onClick={async () => {
                  setError(null);
                  if (nook.shelves.length === 1) {
                    setError('Keep at least one shelf.');
                    return;
                  }
                  const papers = shelf.paper_count === 1 ? '1 paper' : `${shelf.paper_count} papers`;
                  if (!(await confirmAction(`Delete ${shelf.name}? Its ${papers} will move to another shelf.`, { confirmLabel: 'Delete', destructive: true }))) return;
                  try {
                    await deleteShelf(shelf.uuid);
                    onChanged();
                  } catch (err) {
                    setError(err.message);
                  }
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
              </button>
            </div>
          ))}
        </div>
        </section>
        {nook.projects?.length > 0 && (
          // The member's colour for each of their projects: what the papers
          // of theirs that it holds wear in their nook. Theirs alone; the
          // other members each have their own.
          <section className="nook-manager-section" aria-labelledby="manage-projects-title">
            <div className="nook-manager-section-head">
              <div>
                <h4 id="manage-projects-title">Project colors</h4>
                <p>Marks your papers that are in a project. Only you see it.</p>
              </div>
            </div>
            <div className="manage-project-list">
              {nook.projects.map((project) => (
                <label className="manage-project-row" key={project.uuid}>
                  <span className="shelf-color-control" title="Project color">
                    <input
                      className="shelf-color-input"
                      type="color"
                      value={project.color}
                      aria-label={`Color for ${project.name}`}
                      onChange={(e) => {
                        const color = e.target.value;
                        setNook((current) => ({ ...current, projects: current.projects.map((item) => item.uuid === project.uuid ? { ...item, color } : item) }));
                        attempt(() => colorProject(project.uuid, color));
                      }}
                    />
                  </span>
                  <span className="manage-project-name">{project.name}</span>
                </label>
              ))}
            </div>
          </section>
        )}
        <section className="nook-manager-section" aria-labelledby="manage-tags-title">
          <div className="nook-manager-section-head">
            <div>
              <h4 id="manage-tags-title">Tags</h4>
              <p>Private labels you can add to any paper.</p>
            </div>
          </div>
          {nook.tags.length > 0 && (
            <div className="manage-tag-list">
              {nook.tags.map((tag) => (
                <div className="manage-tag-row" key={tag.uuid}>
                  <span className="tag-chip"><span className="cap-text"><span aria-hidden="true">#</span>{tag.name}</span></span>
                  <button
                    className="icon-button tag-delete-button"
                    title={`Delete ${tag.name}`}
                    aria-label={`Delete tag ${tag.name}`}
                    onClick={async () => {
                      if (!(await confirmAction(`Delete #${tag.name} from every paper?`, { confirmLabel: 'Delete', destructive: true }))) return;
                      await deleteTag(tag.uuid);
                      onTagDeleted?.(tag.uuid);
                      onChanged();
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
                  </button>
                </div>
              ))}
            </div>
          )}
          <form className="manage-tag-add" onSubmit={async (event) => {
            event.preventDefault();
            if (!newTagName.trim()) return;
            await createTag(newTagName.trim());
            setNewTagName('');
            onChanged();
          }}>
            <input value={newTagName} onChange={(event) => setNewTagName(event.target.value)} placeholder="New private tag" aria-label="New private tag" maxLength={appLimits.text.tag_name} />
            <button type="submit">Add tag</button>
          </form>
        </section>
      </div>
    </div>
  );
}
