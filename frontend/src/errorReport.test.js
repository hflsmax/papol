import test from 'node:test';
import assert from 'node:assert/strict';
import { raisedOutsidePapol } from '../../shared/errorReport.js';

test("an error from the browser's own controls is not Papol's", () => {
  // Safari's video player: frames with no script behind them.
  assert.equal(raisedOutsidePapol({ stack: 'played@\nsyncControl@\nhandleEvent@' }), true);
  assert.equal(raisedOutsidePapol({ stack: 'played@[native code]\nhandleEvent@[native code]' }), true);
});

test("an error from an extension's script is not Papol's", () => {
  assert.equal(raisedOutsidePapol({ stack: 'run@safari-web-extension://1A2B/content.js:4:12\n@webkit-masked-url://hidden/:1:1' }), true);
  assert.equal(raisedOutsidePapol({ stack: 'TypeError: x\n    at run (chrome-extension://abc/content.js:4:12)' }), true);
});

test("an error with a page script in its stack is Papol's", () => {
  assert.equal(raisedOutsidePapol({ stack: 'render@https://papol.io/assets/index-abc.js:10:5\nforEach@[native code]' }), false);
  assert.equal(raisedOutsidePapol({ stack: 'TypeError: x\n    at render (tauri://localhost/assets/index.js:10:5)' }), false);
  assert.equal(raisedOutsidePapol({ stack: 'run@safari-web-extension://1A2B/content.js:4:12\nrender@https://papol.io/assets/index-abc.js:10:5' }), false);
});

test('an error with no stack may still be Papol\'s', () => {
  assert.equal(raisedOutsidePapol({ message: 'x' }), false);
  assert.equal(raisedOutsidePapol('Script failed'), false);
  assert.equal(raisedOutsidePapol(null), false);
  assert.equal(raisedOutsidePapol({ stack: '' }), false);
});
