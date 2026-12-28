import React, { useEffect } from 'react';
import { useHint } from '../../../shared/useFeatureState.js';
import { LOUNGE_TIP } from '../../../shared/featureStates.js';

// That the Lounge is where friends' news is, said under the way into it
// until the member has been told: by dismissing the card, or by going to
// the Lounge. `here` is whether they are in the Lounge now.
export default function LoungeTip({ here = false }) {
  const [due, tell] = useHint(LOUNGE_TIP);
  useEffect(() => { if (here) tell(); });
  if (!due || here) return null;
  return (
    <span className="learn-papol lounge-tip" role="dialog" aria-labelledby="lounge-tip-title">
      <span className="learn-papol-kicker">Tip</span>
      <strong id="lounge-tip-title">See what your friends are doing here</strong>
      <button type="button" className="learn-papol-close" onClick={tell} aria-label="Dismiss this tip">
        Got it
      </button>
    </span>
  );
}
