import { BACKEND_BASE } from './appUrls.js';
import { DESKTOP_VERSION } from './appEnvironment.js';

export function diagnosticText(value) {
  return String(value || 'Unknown error')
    .replace(/\/Users\/[^/\s]+/g, '/Users/<redacted>')
    .replace(/(authorization:\s*bearer\s+)\S+/ig, '$1<redacted>')
    .slice(0, 2400);
}

// Where the report came from, the same lines in every report.
export function environmentLines(environment = {}) {
  return [
    `Papol version: ${environment.version || DESKTOP_VERSION || 'unknown'}`,
    `Backend: ${BACKEND_BASE || 'not configured'}`,
    `Surface: ${environment.surface || 'desk'}`,
    `Platform: ${environment.platform || 'unknown'}`,
    // Which script the browser says raised it. Papol's own is under its
    // address; an extension's or the browser's own controls are not.
    ...(environment.raisedIn ? [`Raised in: ${diagnosticText(environment.raisedIn)}`] : []),
  ];
}

// Where an error event says its error was raised.
export function raisedIn(event) {
  const place = [event?.lineno, event?.colno].filter(Boolean).join(':');
  return `${event?.filename || 'no script named'}${place ? `:${place}` : ''}`;
}

// An error the browser hides: it gives "Script error." alone, with no
// error, script or place, when no script of the page is on the stack (an
// extension's, or the browser's own). Nothing in a report of one can be
// traced, so none is offered; the trail still keeps it.
export function hiddenByBrowser(event) {
  return !event?.error && !event?.filename && /^Script error\.?$/.test(event?.message || '');
}

export function unexpectedDesktopErrorReport(error, area, environment = {}) {
  const message = diagnosticText(error?.message || error);
  const stack = typeof error?.stack === 'string'
    ? diagnosticText(error.stack.split('\n').slice(0, 8).join('\n'))
    : null;
  const lines = [
    `Automatic Papol ${environment.runtime === 'web' ? 'web' : 'macOS'} error report`,
    '',
    `Area: ${area || 'application runtime'}`,
    `Error type: ${error?.name || typeof error}`,
    `Error: ${message}`,
    ...environmentLines(environment),
    ...(stack ? ['', 'Stack:', stack] : []),
  ];
  return {
    signature: `${area}:${error?.name || typeof error}:${message}`,
    content: lines.join('\n').slice(0, 2000),
  };
}
