import React from 'react';
import { useHint } from '../../../shared/useFeatureState.js';
import { JACKET_TIP } from '../../../shared/featureStates.js';

// That Papol's mark is the way back from a jacket to where the work was
// opened, said under the mark while the member is on a jacket until they
// have been told: by dismissing the card, or by pressing the mark
// (Way.jsx). `lounge` is whether that place is the Lounge, not their nook.
export default function JacketTip({ lounge = false }) {
  const [due, tell] = useHint(JACKET_TIP);
  if (!due) return null;
  return (
    <span className="learn-papol way-tip" role="dialog" aria-labelledby="jacket-tip-title">
      <span className="learn-papol-kicker">Tip</span>
      <strong id="jacket-tip-title">{lounge ? 'Go back to the Lounge here' : 'Go back to your nook here'}</strong>
      <button type="button" className="learn-papol-close" onClick={tell} aria-label="Dismiss this tip">
        Got it
      </button>
    </span>
  );
}
