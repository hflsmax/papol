import React from 'react';
import { Working } from '../../../shared/ui/Waiting.js';

// The one form of a paper's shared details — title, authors, journal,
// year, DOI — wherever they are typed: a PDF being added (PaperUpload.jsx)
// and a paper's details being edited (PaperJacket.jsx). The two differ in
// what they save and in what stands around these fields, never in the
// fields themselves.

// The heading both forms open under.
export function PaperDetailsHeading() {
  return (
    <div className="paper-metadata-heading">
      <h3>Paper Metadata</h3>
    </div>
  );
}

// The line under the heading while the PDF is read, with the way to call
// the reading off: the form stays as it stands (docs/waiting.md).
export function ExtractingLine({ label = 'Extracting…', onCancel }) {
  return (
    <div className="metadata-reading">
      <Working label={label} />
      <button type="button" className="link-button" onClick={onCancel}>Cancel extraction</button>
    </div>
  );
}

// `idPrefix` names the inputs (`<idPrefix>-title`, …); `authorOptions` is
// what the reader may say beside the authors' label (that they are one of
// them, that nobody may download the file), each form's own to decide.
export function PaperDetailsFields({ idPrefix, values, onChange, authorOptions = null }) {
  const field = (name) => ({
    id: `${idPrefix}-${name}`, name, value: values[name] ?? '', onChange,
  });
  return (
    <>
      <div className="form-group">
        <label htmlFor={`${idPrefix}-title`}>Title <span aria-hidden="true">*</span></label>
        <input type="text" required {...field('title')} />
      </div>

      <div className="form-group">
        <div className="field-label-row">
          <label htmlFor={`${idPrefix}-authors`}>Authors (comma-separated)</label>
          {authorOptions}
        </div>
        <input type="text" placeholder="John Doe, Jane Smith" {...field('authors')} />
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor={`${idPrefix}-journal`}>Journal</label>
          <input type="text" {...field('journal')} />
        </div>

        <div className="form-group">
          <label htmlFor={`${idPrefix}-year`}>Year</label>
          <input type="number" min="1900" max="2100" {...field('year')} />
        </div>
      </div>

      <div className="form-group">
        <label htmlFor={`${idPrefix}-doi`}>DOI</label>
        <input type="text" placeholder="10.1234/example" {...field('doi')} />
      </div>
    </>
  );
}
