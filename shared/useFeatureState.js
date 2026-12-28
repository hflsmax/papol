import { useEffect, useSyncExternalStore } from 'react';
import {
  featureStatesVersion, hintsHeld, hintsKnown, isFeatureStateSet, setFeatureState, watchFeatureStates,
} from './featureStates.js';

// What a user has been shown or has chosen (featureStates.js), for a
// component. None of these keeps a copy: each reads what is held for the
// window as the component is drawn, and the component is drawn again on
// every change to it, Papol's answer arriving included. React makes the
// reading and the watching one step (useSyncExternalStore), so there is no
// moment between them in which a change can be missed.
function useFeatureStatesWatched() {
  return useSyncExternalStore(watchFeatureStates, featureStatesVersion, featureStatesVersion);
}

// Whether it is known which hints this user has answered: false on a
// device new to the account until Papol has said, and Papol is asked.
export function useHintsKnown() {
  useFeatureStatesWatched();
  const known = hintsHeld();
  useEffect(() => { if (!known) hintsKnown(); });
  return known;
}

// A state and how to change it: [whether it is set, (on) => whether the
// change was kept].
export function useFeatureState(state) {
  useFeatureStatesWatched();
  return [isFeatureStateSet(state), (on) => setFeatureState(state, on)];
}

// A hint: [whether it is to be shown, what to call once the user has been
// told]. It is to be shown when it has not been answered and that is
// known, so one dismissed on another device is never shown here. Telling
// twice is telling once.
export function useHint(state) {
  const known = useHintsKnown();
  const [answered] = useFeatureState(state);
  const tell = () => { if (!isFeatureStateSet(state)) setFeatureState(state, true); };
  return [known && !answered, tell];
}

// Every state at once, for a screen that lists them: redrawn on any change.
export function useFeatureStates(states) {
  useFeatureStatesWatched();
  return Object.fromEntries(states.map((state) => [state.key, isFeatureStateSet(state)]));
}
