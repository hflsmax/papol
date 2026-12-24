import test from 'node:test';
import assert from 'node:assert/strict';
import { letterBlocks, letterBody, letterInline } from './letter.js';

const site = 'https://papol.io';

test('a letter is read into its headings, paragraphs, pictures, lists and rules', () => {
  const blocks = letterBlocks('# Title\n\n*September 25, 2026*\n\nHello,\nthere.\n\n## 1. One\n\n![A picture of "it"](https://papol.io/x.gif)\n\n- a\n- **b**\n\n---\n\nThe Papol team', site);
  assert.deepEqual(blocks, [
    { kind: 'h', level: 1, parts: ['Title'] },
    { kind: 'p', parts: [{ kind: 'italic', parts: ['September 25, 2026'] }] },
    { kind: 'p', parts: ['Hello, there.'] },
    { kind: 'h', level: 2, parts: ['1. One'] },
    { kind: 'img', alt: 'A picture of "it"', src: 'https://papol.io/x.gif' },
    { kind: 'ul', items: [['a'], [{ kind: 'bold', parts: ['b'] }]] },
    { kind: 'hr' },
    { kind: 'p', parts: ['The Papol team'] },
  ]);
});

test('the marks within a line: bold, italics, code, links, a picture, a line break', () => {
  assert.deepEqual(letterInline('click **[47]** and `[` then [Digs](https://papol.io/digs), *really*\\\nnext', site), [
    'click ', { kind: 'bold', parts: ['[47]'] }, ' and ', { kind: 'code', text: '[' }, ' then ',
    { kind: 'link', href: 'https://papol.io/digs', parts: ['Digs'] }, ', ', { kind: 'italic', parts: ['really'] }, { kind: 'break' }, 'next',
  ]);
  assert.deepEqual(letterInline('![Clicking [47] opens its card](https://papol.io/a.gif)', site),
    [{ kind: 'picture', alt: 'Clicking [47] opens its card', src: 'https://papol.io/a.gif' }]);
  // An address may hold brackets of its own.
  assert.deepEqual(letterInline('[faces on mars](https://en.wikipedia.org/wiki/Cydonia_(Mars))', site),
    [{ kind: 'link', href: 'https://en.wikipedia.org/wiki/Cydonia_(Mars)', parts: ['faces on mars'] }]);
  // A star among words is a star.
  assert.deepEqual(letterInline('2*3*4 and a * alone', site), ['2*3*4 and a * alone']);
});

test('only web addresses make links and pictures', () => {
  assert.deepEqual(letterInline('[x](javascript:alert(1)) ![y](data:image/png;base64,AAAA)', site), ['[x](javascript:alert(1)) ![y](data:image/png;base64,AAAA)']);
  assert.deepEqual(letterBlocks('![y](data:image/png;base64,AAAA)', site), [{ kind: 'p', parts: ['![y](data:image/png;base64,AAAA)'] }]);
});

test("a bare address is a link when it is one of Papol's own, and text when it is not", () => {
  assert.deepEqual(letterInline('Open https://papol.io/digs. Or (https://files.papol.io/a) or https://elsewhere.test/x, or https://papol.io@elsewhere.test', site), [
    'Open ', { kind: 'link', href: 'https://papol.io/digs', parts: ['https://papol.io/digs'] }, '. Or (',
    { kind: 'link', href: 'https://files.papol.io/a', parts: ['https://files.papol.io/a'] }, ') or https://elsewhere.test/x, or https://papol.io@elsewhere.test',
  ]);
});

test('under its subject, a letter starts after its own title', () => {
  assert.deepEqual(letterBody('# Title\n\nHello', site), [{ kind: 'p', parts: ['Hello'] }]);
  assert.deepEqual(letterBody('Hello\n\n## More', site).map((b) => b.kind), ['p', 'h']);
});
