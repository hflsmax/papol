import React from 'react';
import ReactDOM from 'react-dom/client';
import { followTheme } from '../../shared/theme.js';
import { keepSwipesFromHistory } from '../../shared/swipeBack.js';
import { keepPageSteady } from '../../shared/steadyPage.js';
import './configurePlatform.js';
import '../../shared/desktopShell';
import { startFeedbackTrail } from '../../shared/feedbackTrail.js';
import '../../shared/readableStreamIteration.js';
import App, { preloadPdfPage } from './App';
import ErrorBoundary from '../../shared/ui/ErrorBoundary.jsx';
import { hydrateCredential } from '../../shared/credentials.js';
import { startSharingUserState } from '../../shared/featureStates.js';
import { markViewerPerformance } from './performance.js';
import { styles } from './styles.js';

// Light or dark, as chosen on this device, before anything is drawn.
followTheme();

// On iOS, no zoom into a field being typed in.
keepPageSteady();

// Two fingers moved sideways scroll the paper, and never leave it.
keepSwipesFromHistory();

// Every report says what its writer had just done.
startFeedbackTrail('viewer');

markViewerPerformance('bootstrap');

// Install the viewer's layout before React mounts. Injecting this large sheet
// as a React <style> child is unreliable in embedded WebKit: the node can be
// present while its rules are not applied, leaving the high-DPI PDF canvas at
// its intrinsic pixel width. A constructed sheet avoids that path.
const viewerSheet = new CSSStyleSheet();
viewerSheet.replaceSync(styles);
document.adoptedStyleSheets = [...document.adoptedStyleSheets, viewerSheet];

// hydrateCredential reads localStorage synchronously before returning its
// already-resolved promise. Do not make the whole entry module wait through a
// top-level-await turn before mounting the real viewer controls.
void hydrateCredential().then(startSharingUserState, () => {});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary area="the viewer">
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// Let the browser paint the functional React chrome once, then fetch and
// evaluate the much larger page renderer while PDF.js opens the document.
// The nested task matters for a warm cache: module evaluation must not sneak
// into the same pre-paint turn as the toolbar commit.
requestAnimationFrame(() => setTimeout(() => {
  void preloadPdfPage().catch(() => {});
}, 0));
