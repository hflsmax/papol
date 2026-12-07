import { useEffect, useState } from 'react';
import { DESKTOP } from '../desktopShell.js';
import {
  DOWNLOAD_URL,
  attemptHandoff, deferDocument, handoffCapableMac, handoffOffer,
} from '../macHandoff.js';
import { MAC_HANDOFF_RETIRED, isHintDue, setFeatureState } from '../featureStates.js';
import { useHintsKnown } from '../useHintsKnown.js';

// Shown at the top of a document the Mac app could open better, in the
// browser only (USER_STORIES.md §7d). It is a bar and not a dialog because
// the user came here to read, and it never navigates the tab: whatever
// the system does with the address, the reading behind this bar is still
// where it was.
export default function MacHandoffBar() {
  const [offer, setOffer] = useState(null);
  const [state, setState] = useState('offer');

  // "Don't ask again" is kept with the account (featureStates.js): the
  // bar is not offered before it is known whether that was answered.
  const hintsAreKnown = useHintsKnown();
  useEffect(() => {
    if (!hintsAreKnown || !isHintDue(MAC_HANDOFF_RETIRED)) { setOffer(null); return; }
    const made = handoffOffer({
      href: window.location.href,
      desktop: DESKTOP,
      mac: handoffCapableMac(window.navigator),
      session: window.sessionStorage,
    });
    if (!made) return;
    setOffer(made);
  }, [hintsAreKnown]);

  if (!offer) return null;

  // Asked again from the "didn't see it" bar, the question stays on screen
  // while Papol is asked: the user is still answering it.
  const hand = () => {
    setState(state === 'missing' ? 'retrying' : 'trying');
    attemptHandoff(offer.address).then((verdict) => {
      setState(verdict === 'opened' ? 'opened' : 'missing');
    });
  };

  const notNow = () => {
    deferDocument(window.sessionStorage, offer.identity);
    setOffer(null);
  };

  const retire = () => {
    setFeatureState(MAC_HANDOFF_RETIRED, true);
    setOffer(null);
  };

  // A user who asked for this can see their Papol and does not need telling
  // (US-7.34). The bar simply goes.
  if (state === 'opened') return null;

  if (state === 'missing' || state === 'retrying') {
    return (
      <div className="mac-handoff-bar" role="status">
        {/* A question, not a verdict (US-7.34): this tab saw nothing, which
            is not the same as nothing having happened. Papol may well have
            opened behind a window, or be installed and simply slow. */}
        <span className="mac-handoff-message">Didn’t see Papol open?</span>
        {/* Seeing nothing is not the same as having no Papol: it may have
            been slow to start, or the browser's own prompt may have been
            dismissed. So asking again stays one click away, beside the
            download rather than replaced by it. */}
        <button type="button" className="mac-handoff-open" onClick={hand} disabled={state === 'retrying'}>
          {state === 'retrying' ? 'Opening…' : 'Open in Papol'}
        </button>
        <a href={DOWNLOAD_URL} target="_blank" rel="noreferrer">Download Papol for Mac</a>
        <button type="button" className="mac-handoff-dismiss" onClick={notNow}>
          Not now
        </button>
      </div>
    );
  }

  return (
    <div className="mac-handoff-bar" role="status">
      <span className="mac-handoff-message">{offer.label}.</span>
      <button type="button" className="mac-handoff-open" onClick={hand} disabled={state === 'trying'}>
        {state === 'trying' ? 'Opening…' : 'Open in Papol'}
      </button>
      <button type="button" className="mac-handoff-dismiss" onClick={notNow}>
        Not now
      </button>
      <button type="button" className="mac-handoff-dismiss" onClick={retire}>
        Don’t ask again
      </button>
    </div>
  );
}
