import test from 'node:test';
import assert from 'node:assert/strict';
import { letGo } from '../../shared/videoLetGo.js';

// Safari's controls stop listening only while the video is still there, so
// the controls come off first and the source is emptied before the load
// that drops its tracks.
test('a video is let go of with its controls off and its source emptied', () => {
  const done = [];
  const video = {
    removeAttribute: (name) => done.push(`remove ${name}`),
    pause: () => done.push('pause'),
    replaceChildren: () => done.push('no sources'),
    load: () => done.push('load'),
  };
  letGo(video);
  assert.deepEqual(done, ['remove controls', 'pause', 'remove src', 'no sources', 'load']);
});
