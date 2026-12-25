import assert from 'node:assert/strict';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { folderServer, newDigest } from './fixtures/folderPage.mjs';

// A folder an agent gathered, brought in through the real FolderImport
// (USER_STORIES.md §2c); the page and its pretend server are
// fixtures/folderPage.mjs.
const server = await folderServer();
const browser = new Browser();
try {
  await server.listen();
  await browser.start();
  const port = server.httpServer.address().port;
  await browser.navigate(`http://127.0.0.1:${port}/__folder_test`);
  await browser.waitFor('document.querySelectorAll(".folder-row").length === 4', { what: 'the folder\'s rows' });

  // The manifest's works in its order, then the folder's other PDFs; the
  // PDF the nook holds is found by its bytes and never sent.
  await browser.waitFor("document.body.innerText.includes('Already in your nook')", { what: 'the held PDF to be recognised' });
  const rows = () => browser.evaluate(`return [...document.querySelectorAll('.folder-row')].map((row) => ({
    title: row.querySelector('.folder-row-title').value ?? row.querySelector('.folder-row-title').textContent,
    status: row.querySelector('.folder-row-status').textContent,
    checked: row.querySelector('input[type=checkbox]').checked,
  }));`);
  let listed = await rows();
  assert.deepEqual(listed.map((row) => row.status.replace('…', '')).slice(1), ['Not in the folder', 'No PDF: find it yourself', 'Already in your nook']);
  assert.deepEqual(listed.map((row) => row.checked), [true, false, false, false]);
  assert.equal(listed[0].title, 'Manifest title');
  assert.doesNotMatch(await browser.text(), /Not read\./, 'a manifest leaves no note');
  assert.match(await browser.text(), /P\. Wall · Journal of Walls, 2020/, 'a work with no PDF shows the manifest\'s details');
  const sent = await browser.evaluate('return window.seen.filter((step) => step.step === "address").map((step) => step.sha256);');
  assert.deepEqual(sent, [newDigest], 'only the new PDF went up');

  // The reading comes in and fills what the manifest did not say; the
  // manifest's title stands.
  await browser.evaluate('window.readingDone = true; return true;');
  await browser.waitFor('document.querySelector(\'.folder-row input[aria-label="Year"]\')?.value === "2017"', { what: 'the reading to fill the details' });
  assert.equal((await rows())[0].title, 'Manifest title', 'the manifest\'s title is kept over the reading\'s');

  // What the PDF was read for is shown under its title, the user's to
  // correct; the rows with nothing to read show no fields.
  const field = (name) => browser.evaluate(`return document.querySelector('.folder-row input[aria-label="${name}"]').value;`);
  assert.deepEqual(
    [await field('Authors'), await field('Journal'), await field('Year'), await field('DOI')],
    ['Ashish Vaswani', 'NeurIPS', '2017', '10.48550/arXiv.1706.03762'],
  );
  assert.equal(await browser.evaluate('return document.querySelectorAll(".folder-row-fields").length;'), 1);
  // Why it matters, from the manifest, is shown by name on its row.
  assert.equal(await browser.evaluate('return document.querySelector(".folder-row-why textarea").value;'), 'Attention is enough.');
  assert.equal(await browser.evaluate('return document.querySelectorAll(".folder-row-why").length;'), 1);

  // The user files the batch: a new private shelf named after the folder,
  // and one of their tags.
  await browser.evaluate('document.querySelector("#folder-shelf").click(); return true;');
  await browser.waitFor('document.querySelector("#folder-shelf-list [role=option]")');
  const shelfOptions = await browser.evaluate('return [...document.querySelectorAll("#folder-shelf-list [role=option]")].map((o) => o.textContent);');
  assert.deepEqual(shelfOptions, ['Reading · Public', 'New private shelf…']);
  await browser.evaluate('document.querySelector("#folder-shelf-list [role=option]:last-child").click(); return true;');
  await browser.waitFor('document.querySelector("#folder-new-shelf")');
  assert.equal(await browser.evaluate('return document.querySelector("#folder-new-shelf").value;'), 'Transformers review');
  await browser.evaluate('document.querySelector("#folder-tags").focus(); return true;');
  await browser.waitFor('document.querySelector(".tag-dropdown button")');
  await browser.evaluate('document.querySelector(".tag-dropdown button").click(); return true;');
  await browser.waitFor("[...document.querySelectorAll('.tag-chip.selected')].some((chip) => chip.textContent.includes('thesis'))");

  await browser.waitFor('document.querySelector(".form-actions button.primary").textContent === "Add 1 paper"');
  await browser.evaluate('document.querySelector(".form-actions button.primary").click(); return true;');
  await browser.waitFor("document.body.innerText.includes('1 added, 1 already yours, 2 problems.')", { what: 'the summary' });

  const steps = await browser.evaluate('return window.seen;');
  assert.deepEqual(steps.find((step) => step.step === 'shelf').body.is_public, false);
  assert.equal(steps.find((step) => step.step === 'shelf').body.name, 'Transformers review');
  const saves = steps.filter((step) => step.step === 'save').map((step) => step.body);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].file_path, `${newDigest}.pdf`);
  assert.equal(saves[0].title, 'Manifest title');
  assert.equal(saves[0].doi, '10.48550/arXiv.1706.03762');
  assert.equal(saves[0].shelf_uuid, 's-new');
  assert.deepEqual(saves[0].tag_uuids, ['t-1']);
  assert.equal(saves[0].thought, 'Attention is enough.');
  assert.equal(saves[0].initial_comment, undefined, 'and no dig');
  assert.equal(await browser.evaluate('return window.added === true && !window.reported;'), true);
  listed = await rows();
  assert.equal(listed[0].status, 'Added');
  // PDFs dropped together come through the same review, unnamed, with
  // the agent's prompt offered, folded, since there is no manifest.
  await browser.navigate(`http://127.0.0.1:${port}/__folder_test?loose`);
  await browser.waitFor("document.body.innerText.includes('Already in your nook')", { what: 'the loose PDFs\' review' });
  assert.equal(await browser.evaluate('return document.querySelector(".folder-import h3").textContent;'), 'Papers to add');
  assert.equal(await browser.evaluate('return document.querySelectorAll(".folder-row").length;'), 2);
  assert.equal(await browser.evaluate('return !!document.querySelector("details.folder-agent-hint:not([open]) pre");'), true);
  // Several PDFs chosen together: each row shows its own reading, and one
  // that could not be read says so. A detail typed over is what is saved.
  await browser.navigate(`http://127.0.0.1:${port}/__folder_test?several`);
  // No reading holds up the next PDF: all three are being read at once.
  await browser.waitFor('[...document.querySelectorAll(".folder-row-status")].filter((s) => /Reading/.test(s.textContent)).length === 3', { what: 'three PDFs being read' });
  await browser.evaluate('window.readingDone = true; return true;');
  await browser.waitFor('document.querySelector(".folder-row-unread")', { what: 'every row\'s reading' });
  const details = await browser.evaluate(`return [...document.querySelectorAll('.folder-row')].map((row) => ({
    fields: [...row.querySelectorAll('.folder-row-field')].map((input) => input.value),
    unread: !!row.querySelector('.folder-row-unread'),
  }));`);
  assert.deepEqual(details, [
    { fields: ['Ashish Vaswani, Noam Shazeer, Niki Parmar', 'NeurIPS', '2017', '10.48550/arXiv.1706.03762'], unread: false },
    { fields: ['Jacob Devlin, Ming-Wei Chang, Kenton Lee, Kristina Toutanova', 'NAACL', '2019', '10.18653/v1/N19-1423'], unread: false },
    { fields: ['', '', '', ''], unread: true },
  ]);
  await browser.evaluate(`
    const input = document.querySelectorAll('.folder-row')[2].querySelector('input[aria-label="Authors"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Ada Lovelace, Charles Babbage');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;`);
  await browser.waitFor('document.querySelector(".form-actions button.primary").textContent === "Add 3 papers"');
  await browser.evaluate('document.querySelector(".form-actions button.primary").click(); return true;');
  await browser.waitFor("document.body.innerText.includes('3 added.')", { what: 'the three saved' });
  const saved = (await browser.evaluate('return window.seen;')).filter((step) => step.step === 'save').map((step) => step.body);
  assert.deepEqual(saved.map((body) => [body.title, body.authors, body.journal, body.year, body.doi]), [
    ['Attention Is All You Need', '["Ashish Vaswani","Noam Shazeer","Niki Parmar"]', 'NeurIPS', 2017, '10.48550/arXiv.1706.03762'],
    ['BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding', '["Jacob Devlin","Ming-Wei Chang","Kenton Lee","Kristina Toutanova"]', 'NAACL', 2019, '10.18653/v1/N19-1423'],
    ['Scan 0042', '["Ada Lovelace","Charles Babbage"]', null, null, null],
  ]);
  assert.match(await browser.text(), /Jacob Devlin, Ming-Wei Chang, Kenton Lee, Kristina Toutanova · NAACL, 2019 · 10\.18653/);

  // A manifest that says each work's authors, year and publication: they
  // are on the rows from the first, before any reading is in. The user
  // stops the readings, and the papers are saved with what the manifest said.
  await browser.navigate(`http://127.0.0.1:${port}/__folder_test?described`);
  await browser.waitFor('[...document.querySelectorAll(".folder-row-status")].filter((s) => /Reading/.test(s.textContent)).length === 3', { what: 'the described folder being read' });
  const described = () => browser.evaluate(`return [...document.querySelectorAll('.folder-row')].map((row) => [...row.querySelectorAll('.folder-row-fields input')].map((input) => input.value));`);
  const manifestSays = [
    ['Ashish Vaswani, Noam Shazeer', 'Advances in Neural Information Processing Systems', '2017', ''],
    ['Jacob Devlin, Ming-Wei Chang', 'NAACL-HLT', '2019', ''],
    ['A. M. Turing', 'Mind', '1950', ''],
  ];
  assert.deepEqual(await described(), manifestSays, 'the manifest\'s details show while the PDFs are read');
  const actions = () => browser.evaluate('return [...document.querySelectorAll(".form-actions button")].map((button) => button.textContent);');
  assert.deepEqual(await actions(), ['Cancel', 'Stop reading', 'Add 3 papers']);
  await browser.evaluate('[...document.querySelectorAll(".form-actions button")].find((button) => button.textContent === "Stop reading").click(); return true;');
  await browser.waitFor('[...document.querySelectorAll(".folder-row-status")].every((s) => s.textContent === "New")', { what: 'the readings to be stopped' });
  assert.deepEqual(await actions(), ['Cancel', 'Add 3 papers']);
  // A reading that would have come in is no longer listened for.
  await browser.evaluate('window.readingDone = true; return true;');
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.deepEqual(await described(), manifestSays);
  await browser.evaluate('document.querySelector(".form-actions button.primary").click(); return true;');
  await browser.waitFor("document.body.innerText.includes('3 added.')", { what: 'the described three saved' });
  const kept = (await browser.evaluate('return window.seen;')).filter((step) => step.step === 'save').map((step) => step.body);
  assert.deepEqual(kept.map((body) => [body.title, body.authors, body.journal, body.year, body.doi]), [
    ['Attention Is All You Need', '["Ashish Vaswani","Noam Shazeer"]', 'Advances in Neural Information Processing Systems', 2017, null],
    ['BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding', '["Jacob Devlin","Ming-Wei Chang"]', 'NAACL-HLT', 2019, null],
    ['Computing Machinery and Intelligence', '["A. M. Turing"]', 'Mind', 1950, null],
  ]);
  console.log('folder: the manifest orders and annotates the review, the nook\'s own PDF is skipped unsent, missing and PDF-less works are listed, the user\'s shelf and tag file the batch, loose PDFs come through the same review with the prompt offered, each PDF\'s reading is shown on its row, to correct, and the manifest\'s details show from the first and are what is saved when the readings are stopped');
} catch (error) {
  await browser.capture('folder-smoke');
  throw error;
} finally {
  await browser.stop();
  await server.close();
}
