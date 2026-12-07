import test from 'node:test';
import assert from 'node:assert/strict';

test('paper download URLs use the shared deployment URL policy', async () => {
  const { pdfHref } = await import('../../shared/api/papers.js');
  assert.equal(pdfHref({ file_path: 'paper.pdf' }), '/uploads/paper.pdf');
  // The address the server gives for the file, when it gives one, is where the bytes are.
  assert.equal(pdfHref({ file_path: 'paper.pdf', file_url: 'https://files.example.test/uploads/paper.pdf' }), 'https://files.example.test/uploads/paper.pdf');
  assert.equal(pdfHref({ file_path: 'paper.pdf', file_url: '/uploads/paper.pdf' }), '/uploads/paper.pdf');
});

test("a card's file is fetched from Papol's route for the card, which the service names from the root", async () => {
  const { boardFileBlob } = await import('../../shared/api/boards.js');
  const asked = [];
  const realFetch = globalThis.fetch, realCreate = URL.createObjectURL;
  globalThis.fetch = async (input) => { asked.push(String(input)); return new Response(new Uint8Array(3), { headers: { 'content-type': 'image/png' } }); };
  URL.createObjectURL = () => 'blob:card';
  try {
    assert.equal(await boardFileBlob({ uuid: 'a-card', file_url: '/api/board-items/a-card/file' }), 'blob:card');
    assert.deepEqual(asked, ['/api/board-items/a-card/file']);
  } finally {
    globalThis.fetch = realFetch;
    URL.createObjectURL = realCreate;
  }
});
