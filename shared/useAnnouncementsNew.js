import { ANNOUNCEMENTS_NEW } from './featureStates.js';
import { useHint } from './useFeatureState.js';

// Whether Announcements still wears its dot for this member, and what to
// call when they open it. The dot is a hint like any other
// (featureStates.js): everyone has it until they open the tab once, on
// any device, and it is not shown before Papol has said.
export function useAnnouncementsNew() {
  return useHint(ANNOUNCEMENTS_NEW);
}
