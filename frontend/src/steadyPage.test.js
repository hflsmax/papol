import assert from 'node:assert/strict';
import test from 'node:test';
import { commonStyles } from '../../shared/commonStyles.js';
import { isIos, steadyViewport } from '../../shared/steadyPage.js';

test('an iPhone and an iPad are iOS; a Mac and an Android phone are not', () => {
  assert.equal(isIos({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 }), true);
  assert.equal(isIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(isIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(isIos({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', platform: 'Linux armv81', maxTouchPoints: 5 }), false);
});

test('a focus never zooms the viewport: its greatest scale is one, said once', () => {
  const steady = steadyViewport('width=device-width, initial-scale=1.0');
  assert.equal(steady, 'width=device-width, initial-scale=1.0, maximum-scale=1');
  assert.equal(steadyViewport(steady), steady);
});

test('on a touch screen a field is sixteen pixels and the page is cut at its edge', () => {
  const touch = commonStyles.slice(commonStyles.indexOf('@media (pointer: coarse)'));
  assert.match(touch, /html, body \{[^}]*overflow-x: clip;/);
  for (const step of ['2xs', 'xs', 'sm', 'md', 'base']) assert.match(touch, new RegExp(`--fs-${step}: 1rem;`));
});
