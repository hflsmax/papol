import { BACKEND_BASE } from './appUrls.js';
import { DESKTOP_VERSION } from './appEnvironment.js';

export function diagnosticText(value) {
  return String(value || 'Unknown error')
    .replace(/\/Users\/[^/\s]+/g, '/Users/<redacted>')
    .replace(/(authorization:\s*bearer\s+)\S+/ig, '$1<redacted>')
    .slice(0, 2400);
}

// An error raised by code that is not Papol's: the browser's own controls
// (Safari's player for a video) or an extension's script. Its stack names
// no page script at all, or only an extension's. An error with no stack
// may still be Papol's.
const ADDRESS = /[a-z][\w+.-]*:\/\/\S+/ig;
const OUTSIDE = /^(?:[a-z-]*extension|webkit-masked-url|user-script):/i;

export function raisedOutsidePapol(error) {
  const stack = typeof error?.stack === 'string' ? error.stack.trim() : '';
  if (!stack) return false;
  const addresses = stack.match(ADDRESS) || [];
  return addresses.every((address) => OUTSIDE.test(address));
}

// Where the report came from, the same lines in every report.
export function environmentLines(environment = {}) {
  return [
    `Papol version: ${environment.version || DESKTOP_VERSION || 'unknown'}`,
    `Backend: ${BACKEND_BASE || 'not configured'}`,
    `Surface: ${environment.surface || 'desk'}`,
    `Platform: ${environment.platform || 'unknown'}`,
  ];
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
