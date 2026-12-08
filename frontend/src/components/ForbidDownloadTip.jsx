import React, { useEffect, useState } from 'react';
import { useHintsKnown } from '../../../shared/useHintsKnown.js';
import { FEATURE_STATES_TAKEN, FORBID_DOWNLOAD_TIP, isFeatureStateSet, setFeatureState } from '../../../shared/featureStates.js';

// What "Forbid download" is for, said under the box on the upload form
// until the uploader has been told: by dismissing the card, or by ticking
// the box (PaperUpload.jsx), whose own question then says it is for good.
export default function ForbidDownloadTip() {
  const known = useHintsKnown();
  const [told, setTold] = useState(() => isFeatureStateSet(FORBID_DOWNLOAD_TIP));
  useEffect(() => {
    const look = () => { if (isFeatureStateSet(FORBID_DOWNLOAD_TIP)) setTold(true); };
    window.addEventListener(FEATURE_STATES_TAKEN, look);
    return () => window.removeEventListener(FEATURE_STATES_TAKEN, look);
  }, []);
  if (told || !known) return null;
  return (
    <span className="learn-papol no-download-tip" role="dialog" aria-labelledby="no-download-tip-title">
      <span className="learn-papol-kicker">Tip</span>
      <strong id="no-download-tip-title">Show a PDF without handing it out</strong>
      <span>
        Turn this on for copyrighted content or a draft not ready for release.
        It can still be viewed, but nobody can download it.
      </span>
      <button type="button" className="learn-papol-close" onClick={() => { setFeatureState(FORBID_DOWNLOAD_TIP, true); setTold(true); }} aria-label="Dismiss this tip">
        Got it
      </button>
    </span>
  );
}
