import assert from 'node:assert/strict';
import test from 'node:test';

import { BAR_KEY, barHidden, chooseBarHidden, subscribeBarHidden } from './barHidden.js';

test('the bar is shown until the reader hides it, and the choice is kept on the device', (t) => {
  const kept = new Map();
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => { kept.set(key, String(value)); },
      removeItem: (key) => { kept.delete(key); },
    },
  });
  t.after(() => {
    if (had) Object.defineProperty(globalThis, 'localStorage', had);
    else delete globalThis.localStorage;
  });
  assert.equal(barHidden(), false);

  let heard = 0;
  const stop = subscribeBarHidden(() => { heard += 1; });
  chooseBarHidden(true);
  assert.equal(barHidden(), true);
  assert.equal(localStorage.getItem(BAR_KEY), 'hidden');
  assert.equal(heard, 1);

  chooseBarHidden(false);
  assert.equal(barHidden(), false);
  assert.equal(localStorage.getItem(BAR_KEY), null);
  assert.equal(heard, 2);

  stop();
  chooseBarHidden(true);
  assert.equal(heard, 2);
  chooseBarHidden(false);
});
