import test from 'node:test';
import assert from 'node:assert/strict';
import { hiddenByBrowser, raisedIn, unexpectedDesktopErrorReport } from '../../shared/errorReport.js';

test('a report says which script the browser blames', () => {
  const event = { filename: 'https://papol.io/assets/index-abc.js', lineno: 10, colno: 5 };
  assert.equal(raisedIn(event), 'https://papol.io/assets/index-abc.js:10:5');
  const report = unexpectedDesktopErrorReport(new Error('x'), 'JavaScript runtime', { runtime: 'web', raisedIn: raisedIn(event) });
  assert.match(report.content, /^Raised in: https:\/\/papol\.io\/assets\/index-abc\.js:10:5$/m);
});

test('an error no script is named for says so', () => {
  // Safari's own video controls: "Can't find variable: EmptyRanges".
  assert.equal(raisedIn({ filename: '', lineno: 0, colno: 0 }), 'no script named');
  assert.equal(raisedIn({ filename: 'safari-web-extension://1A2B/content.js', lineno: 4, colno: 12 }), 'safari-web-extension://1A2B/content.js:4:12');
});

test('a report built without an error event has no such line', () => {
  assert.doesNotMatch(unexpectedDesktopErrorReport(new Error('x'), 'rendering this page').content, /Raised in/);
});

test('an error the browser hides is told from one it names', () => {
  assert.equal(hiddenByBrowser({ message: 'Script error.', filename: '', lineno: 0, colno: 0, error: null }), true);
  assert.equal(hiddenByBrowser({ message: 'Script error.', filename: 'https://papol.io/assets/index-abc.js', error: null }), false);
  assert.equal(hiddenByBrowser({ message: 'Script error.', filename: '', error: new Error('Script error.') }), false);
  assert.equal(hiddenByBrowser({ message: 'ResizeObserver loop completed with undelivered notifications.', filename: '', error: null }), false);
});
