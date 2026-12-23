import test from 'node:test';
import assert from 'node:assert/strict';
import { paperEdgeDirection } from './paperEdgeShortcut.js';

test('Cmd or Ctrl with an arrow asks for an end of the paper', () => {
  assert.equal(paperEdgeDirection({ key: 'ArrowUp', metaKey: true }), 'start');
  assert.equal(paperEdgeDirection({ key: 'ArrowDown', metaKey: true }), 'end');
  assert.equal(paperEdgeDirection({ key: 'ArrowDown', ctrlKey: true }), 'end');
});

test('leaves plain, shifted and Alt arrows alone', () => {
  assert.equal(paperEdgeDirection({ key: 'ArrowDown' }), null);
  assert.equal(paperEdgeDirection({ key: 'ArrowUp', metaKey: true, shiftKey: true }), null);
  assert.equal(paperEdgeDirection({ key: 'ArrowUp', metaKey: true, altKey: true }), null);
  assert.equal(paperEdgeDirection({ key: 'ArrowLeft', metaKey: true }), null);
});
