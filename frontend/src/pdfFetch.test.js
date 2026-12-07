import assert from 'node:assert/strict';
import test from 'node:test';

import { pdfFetchCredentials } from './pdfFetch.js';

test('cross-origin PDFs are fetched without cookies', () => {
  assert.equal(pdfFetchCredentials('https://papol.io/uploads/paper.pdf', 'tauri://localhost'), 'omit');
});

test('same-origin and relative PDF routes retain session credentials', () => {
  assert.equal(pdfFetchCredentials('https://papol.io/uploads/paper.pdf', 'https://papol.io'), 'include');
  assert.equal(pdfFetchCredentials('/uploads/paper.pdf', 'https://papol.io'), 'include');
});
