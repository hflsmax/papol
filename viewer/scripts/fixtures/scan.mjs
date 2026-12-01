// A scanned paper, made here: three pages that are each one picture, and
// the words a better eye read on them, as the Worker keeps them beside a
// scan (cloudflare/src/papers/ocr.ts).
//
// The pictures are photographs of two typeset pages, taken by the browser
// the smoke already drives, and the words are measured on those pages as
// they were photographed, so each word's box is where its ink is. The three
// pages are the three kinds of scan Papol meets:
//
//   1  a scan with the scanner's own text over it: misread, and laid a line
//      off where it is printed (invisible, as a scanner leaves it);
//   2  a scan with no text at all;
//   3  a page printed sideways: page 1's picture on its side, with no text,
//      which the better eye reads turned upright ("turned": "left").
//
// A fixture nobody can read is a fixture nobody maintains, so it is built
// on each run and no binary is kept.

const WIDTH = 612;
const HEIGHT = 792;

const PARAGRAPHS = [
  'Smoke rises from every fire that burns in the open air, and it carries with it the fine particles that the flame could not consume. It drifts with the wind, settles in low places, and thins as it climbs above the ground.',
  'Those who study it measure how far it travels and how long it lingers, and they compare what they find with what others have seen. A careful observer keeps a ledger of each burning: the fuel, the weather, and the hour at which the first plume was seen.',
  'What is known of smoke begins with the work of others [1], who first measured it in the open, and with those who followed them [2, 3] since. The latest of them [3] asks where it goes once the fire is out.',
  'We take up that question here. Our instruments are plain, a lantern and a marked pole, and our method is to return to the same clearing on forty mornings and to write down what the lantern shows.',
];
const MORE = [
  'The clearing lies in a shallow valley, and on still mornings the smoke gathers there like water in a bowl. We found that it lingers longest after rain, when the air near the ground is cold and heavy.',
  'On windy days the plume is torn apart within a furlong of the fire, and the lantern shows nothing beyond the second marker. This agrees with the earlier measurements [2], though our clearing is narrower than theirs.',
  'A ledger of forty mornings is a small thing, and we do not claim more for it than it can bear. Still, the pattern is steady enough to be worth setting down for whoever returns to the question.',
];
const REFERENCES = [
  '[1] A. Author. The Cited Work. Journal of Smoke, 12(3):101–118, 1987.',
  '[2] B. Author and C. Writer. Another Work on Smoke. Journal of Smoke, 14(1):9–31, 1989.',
  '[3] D. Scholar. A Third Work on Smoke. Proceedings of the Fire Symposium, pages 44–52, 1991.',
];

const sheet = (body) => `<!doctype html><meta charset="utf-8"><style>
  html, body { margin: 0; background: #f4f1e8; }
  body { width: ${WIDTH}px; height: ${HEIGHT}px; box-sizing: border-box; padding: 64px 72px; font: 11px/15px "Times New Roman", Times, "Liberation Serif", serif; color: #1b1b1b; overflow: hidden; }
  h1 { font-size: 18px; line-height: 24px; text-align: center; margin: 0 0 6px; }
  .by { text-align: center; margin: 0 0 18px; font-style: italic; }
  h2 { font-size: 12px; line-height: 16px; margin: 14px 0 6px; }
  p { margin: 0 0 8px; text-align: justify; }
  .ref { text-align: left; padding-left: 20px; text-indent: -20px; margin: 0 0 4px; }
</style>${body}`;

const p = (text, cls = '') => `<p${cls ? ` class="${cls}"` : ''}>${text}</p>`;
const FIRST = sheet(`<h1>On the Lingering of Smoke in Still Air</h1><p class="by">A. Lanternist and B. Polekeeper</p>
  <h2>Abstract</h2>${p(PARAGRAPHS[0])}
  <h2>1 Introduction</h2>${PARAGRAPHS.slice(1).map((text) => p(text)).join('')}
  <h2>2 Method</h2>${p(MORE[0])}`);
const SECOND = sheet(`<h2>3 Findings</h2>${MORE.slice(1).map((text) => p(text)).join('')}${p(PARAGRAPHS[1])}
  <h2>References</h2>${REFERENCES.map((text) => p(text, 'ref')).join('')}`);

// The page's lines as Google gives them: a box round each line and its
// tokens, as fractions of the page. A mark of punctuation is a token of its
// own, and a token the next follows with no space says so.
const MEASURE = `
  const W = ${WIDTH}, H = ${HEIGHT};
  const tokens = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement.closest('style')) continue;
    for (const word of node.data.matchAll(/\\S+/g)) {
      const parts = [...word[0].matchAll(/[\\p{L}\\p{N}]+(?:-[\\p{L}\\p{N}]+)*|[^\\p{L}\\p{N}]/gu)];
      parts.forEach((part, n) => {
        const range = document.createRange();
        range.setStart(node, word.index + part.index);
        range.setEnd(node, word.index + part.index + part[0].length);
        const box = range.getBoundingClientRect();
        tokens.push({ text: part[0], left: box.left, right: box.right, top: box.top, bottom: box.bottom, glued: n < parts.length - 1 });
      });
    }
  }
  const lines = [];
  for (const token of tokens) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.top - token.top) < 4 && token.left >= last.right - 1) {
      last.tokens.push(token);
      last.right = token.right;
    } else {
      lines.push({ top: token.top, right: token.right, tokens: [token] });
    }
  }
  // A box round the ink: a browser's line box is taller than its letters.
  return lines.map(({ tokens }) => {
    const size = tokens[0].bottom - tokens[0].top;
    const top = tokens[0].top + 0.2 * size, bottom = tokens[0].bottom - 0.02 * size;
    return {
      box: [tokens[0].left / W, top / H, tokens[tokens.length - 1].right / W, bottom / H],
      words: tokens.map((t) => (t.glued ? [t.text, t.left / W, t.right / W, 1] : [t.text, t.left / W, t.right / W])),
    };
  });`;

// What a scanner's OCR of thirty years ago made of a line.
function misread(text) {
  let n = 0;
  return text
    .replace(/rn/g, 'm')
    .replace(/fi/g, 'fl')
    .replace(/[leoh]/g, (c) => ((n += 1) % 3 ? c : { l: '1', e: 'c', o: '0', h: 'b' }[c]))
    .replace(/ (?=\w{1,3} )/g, '');
}

const escaped = (text) => text.replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&');

function pdf(pages, images) {
  const objects = [];
  const add = (body) => { objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1')); return objects.length; };
  const catalog = add('');
  const tree = add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pictures = images.map(({ jpeg, width, height }) => add(Buffer.concat([
    Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, 'latin1'),
    jpeg,
    Buffer.from('\nendstream', 'latin1'),
  ])));
  const kids = pages.map(({ box, picture, content }) => {
    const stream = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    return add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${box[0]} ${box[1]}] /Resources << /Font << /F1 ${font} 0 R >> /XObject << /Im ${pictures[picture]} 0 R >> >> /Contents ${stream} 0 R >>`);
  });
  objects[catalog - 1] = Buffer.from(`<< /Type /Catalog /Pages ${tree} 0 R >>`, 'latin1');
  objects[tree - 1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((n) => `${n} 0 R`).join(' ')}] /Count ${kids.length} >>`, 'latin1');
  const chunks = [Buffer.from('%PDF-1.4\n', 'latin1')];
  let length = chunks[0].length;
  const offsets = objects.map((object, index) => {
    const at = length;
    const chunk = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`, 'latin1'), object, Buffer.from('\nendobj\n', 'latin1')]);
    chunks.push(chunk);
    length += chunk.length;
    return at;
  });
  chunks.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${
    offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  }trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${length}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(chunks);
}

/**
 * The scan and its better words: { pdf, ocr, lines }, `lines` being each
 * upright page's lines as they were measured. `browser` is a started CDP
 * browser (scripts/share-e2e/cdp.mjs); it is left on a blank page.
 */
export async function scanFixture(browser) {
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, width: WIDTH, height: HEIGHT });
  const photographed = [];
  for (const html of [FIRST, SECOND]) {
    await browser.navigate(`data:text/html;base64,${Buffer.from(html).toString('base64')}`);
    await browser.evaluate('return document.fonts.ready.then(() => true);');
    const lines = await browser.evaluate(MEASURE);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    photographed.push({ lines, image: { jpeg: Buffer.from(data, 'base64'), width: WIDTH * 2, height: HEIGHT * 2 } });
  }
  await browser.navigate('about:blank');

  const upright = `q ${WIDTH} 0 0 ${HEIGHT} 0 0 cm /Im Do Q`;
  // The scanner's own reading of page 1: every line misread, set a third
  // of a line too low and none too wide, and never drawn (3 Tr).
  const own = photographed[0].lines.map((line) => {
    const text = misread(line.words.map((word) => word[0] + (word[3] ? '' : ' ')).join('').trim());
    const size = Math.max(6, (line.box[3] - line.box[1]) * HEIGHT * 0.95);
    return `BT 3 Tr /F1 ${size.toFixed(1)} Tf ${(line.box[0] * WIDTH).toFixed(1)} ${(HEIGHT - line.box[3] * HEIGHT - 0.35 * size).toFixed(1)} Td (${escaped(text)}) Tj ET`;
  }).join('\n');
  // Page 3 lies on its side: the picture's left edge along the bottom of
  // a sheet as wide as the page is tall, its lines reading up the sheet.
  const sideways = `q 0 ${WIDTH} ${-HEIGHT} 0 ${HEIGHT} 0 cm /Im Do Q`;

  return {
    pdf: pdf([
      { box: [WIDTH, HEIGHT], picture: 0, content: `${upright}\n${own}` },
      { box: [WIDTH, HEIGHT], picture: 1, content: upright },
      { box: [HEIGHT, WIDTH], picture: 0, content: sideways },
    ], photographed.map(({ image }) => image)),
    ocr: {
      version: 1,
      engine: 'fixture',
      pages: [
        { number: 1, lines: photographed[0].lines },
        { number: 2, lines: photographed[1].lines },
        { number: 3, lines: photographed[0].lines, turned: 'left' },
      ],
    },
    lines: photographed.map(({ lines }) => lines),
  };
}
