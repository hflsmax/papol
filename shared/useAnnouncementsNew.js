import { useCallback, useEffect, useState } from 'react';
import { ANNOUNCEMENTS_NEW, FEATURE_STATES_TAKEN, isHintDue, setFeatureState } from './featureStates.js';

// Told on `window` when the member opens Announcements, so the dot goes
// from everything that wears it (the tab, their avatar on the bar) at once.
const OPENED = 'papol:announcements-opened';

// Whether Announcements still wears its dot for this member, and what to
// call when they open it. The dot is a hint like any other
// (featureStates.js): everyone has it until they open the tab once, on
// any device, and it is not shown before Papol has said.
export function useAnnouncementsNew() {
  const [isNew, setIsNew] = useState(() => isHintDue(ANNOUNCEMENTS_NEW));
  useEffect(() => {
    const look = () => setIsNew(isHintDue(ANNOUNCEMENTS_NEW));
    look();
    window.addEventListener(FEATURE_STATES_TAKEN, look);
    window.addEventListener(OPENED, look);
    return () => {
      window.removeEventListener(FEATURE_STATES_TAKEN, look);
      window.removeEventListener(OPENED, look);
    };
  }, []);
  const opened = useCallback(() => {
    if (!isHintDue(ANNOUNCEMENTS_NEW)) return;
    setFeatureState(ANNOUNCEMENTS_NEW, true);
    window.dispatchEvent(new Event(OPENED));
  }, []);
  return [isNew, opened];
}
