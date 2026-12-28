import React from 'react';
import { useHint } from '../../../shared/useFeatureState.js';
import { NOOK_TIP } from '../../../shared/featureStates.js';

// That the button over the Lounge is the way back to the member's own
// nook, said under it while they are in the Lounge until they have been
// told: by dismissing the card, or by pressing the button (Way.jsx).
export default function NookTip() {
  const [due, tell] = useHint(NOOK_TIP);
  if (!due) return null;
  return (
    <span className="learn-papol lounge-tip" role="dialog" aria-labelledby="nook-tip-title">
      <span className="learn-papol-kicker">Tip</span>
      <strong id="nook-tip-title">Go back to your nook here</strong>
      <button type="button" className="learn-papol-close" onClick={tell} aria-label="Dismiss this tip">
        Got it
      </button>
    </span>
  );
}
