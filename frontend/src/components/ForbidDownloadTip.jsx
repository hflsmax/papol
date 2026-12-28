import React from 'react';
import { useHint } from '../../../shared/useFeatureState.js';
import { FORBID_DOWNLOAD_TIP } from '../../../shared/featureStates.js';

// What "Forbid download" is for, said under the box on the upload form
// until the uploader has been told: by dismissing the card, or by ticking
// the box (PaperUpload.jsx), whose own question then says it is for good.
export default function ForbidDownloadTip() {
  const [due, tell] = useHint(FORBID_DOWNLOAD_TIP);
  if (!due) return null;
  return (
    <span className="learn-papol no-download-tip" role="dialog" aria-labelledby="no-download-tip-title">
      <span className="learn-papol-kicker">Tip</span>
      <strong id="no-download-tip-title">Keep this PDF view-only</strong>
      <button type="button" className="learn-papol-close" onClick={tell} aria-label="Dismiss this tip">
        Got it
      </button>
    </span>
  );
}
