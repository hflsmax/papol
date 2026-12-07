import { useEffect, useState } from 'react';
import { FEATURE_STATES_TAKEN, hintsKnown } from './featureStates.js';

// Whether it is known which hints this user has answered (featureStates.js),
// for a screen that would show one: false on a device new to the account
// until Papol has said, so a hint dismissed elsewhere is never shown here.
export function useHintsKnown() {
  const [known, setKnown] = useState(hintsKnown);
  useEffect(() => {
    const look = () => setKnown(hintsKnown());
    look();
    window.addEventListener(FEATURE_STATES_TAKEN, look);
    return () => window.removeEventListener(FEATURE_STATES_TAKEN, look);
  }, []);
  return known;
}
