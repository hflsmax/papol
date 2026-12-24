// An announcement as the admin wrote it, in Markdown, read into what a
// page draws: the same letter the email carries, by the same rules as
// the Worker's (cloudflare/src/jobs/letter.ts), so it reads in Papol as it
// did in the mail app. Only what a letter uses: headings, paragraphs,
// **bold**, *italics*, `code`, [links](url), ![pictures](url), a bare
// address on Papol's own site (a link too), bullet lists, --- rules and a
// line ending in \ for a line break. Nothing here makes markup: the page
// draws each piece as an element of its own (components/Letter.jsx).

// Only web addresses make links or pictures; anything else stays text.
const safeUrl = (url) => /^https?:\/\//i.test(url.trim());

// The words of a link or picture, which may hold one level of brackets
// ("Clicking [47] opens its card"), then its address.
const LABEL = String.raw`((?:[^\[\]]|\[[^\]]*\])*)`;
const ONLY_PICTURE = new RegExp(String.raw`^!\[${LABEL}\]\(((?:[^()\s]|\([^()\s]*\))+)\)$`);
const MARKS = new RegExp([
  String.raw`!\[${LABEL}\]\(((?:[^()\s]|\([^()\s]*\))+)\)`, // 1, 2: a picture
  String.raw`\[${LABEL}\]\(((?:[^()\s]|\([^()\s]*\))+)\)`, // 3, 4: a link
  '`([^`]+)`', // 5: code
  String.raw`\*\*([^*]+)\*\*`, // 6: bold
  String.raw`(?<![*\w])\*([^*\n]+)\*(?![*\w])`, // 7: italics
  String.raw`(https?:\/\/[^\s<>"]+)`, // 8: a bare address
  String.raw`(\\\n)`, // 9: a line break
].join('|'), 'g');

// Whether an address is one of Papol's own: on the site's host, or a host
// under it.
function ours(address, site) {
  try {
    const host = new URL(address).hostname.toLowerCase();
    const home = new URL(site).hostname.toLowerCase();
    return host === home || host.endsWith(`.${home}`);
  } catch {
    return false;
  }
}

// Where a bare address ends: before the punctuation of the sentence
// around it. A closing bracket stays only if the address opened it.
function addressEnd(found) {
  let end = found.length;
  for (;;) {
    const address = found.slice(0, end);
    const last = address[end - 1];
    const closes = { ')': '(', ']': '[', '}': '{' }[last];
    if (/[.,;:!?'*_~’”»…]/.test(last)) end -= 1;
    else if (closes && address.split(last).length > address.split(closes).length) end -= 1;
    else return end;
  }
}

// One block's words as pieces: strings, and { kind, … } for each mark. A
// line's end within a paragraph is a space, as in the email.
export function letterInline(text, site) {
  const out = [];
  const say = (words) => {
    const plain = words.replace(/\n/g, ' ');
    if (!plain) return;
    if (typeof out[out.length - 1] === 'string') out[out.length - 1] += plain;
    else out.push(plain);
  };
  let last = 0;
  for (const m of text.matchAll(MARKS)) {
    let taken = m[0].length;
    let piece = null;
    if (m[2] !== undefined) piece = safeUrl(m[2]) ? { kind: 'picture', alt: m[1], src: m[2] } : null;
    else if (m[4] !== undefined) piece = safeUrl(m[4]) ? { kind: 'link', href: m[4], parts: letterInline(m[3], site) } : null;
    else if (m[5] !== undefined) piece = { kind: 'code', text: m[5] };
    else if (m[6] !== undefined) piece = { kind: 'bold', parts: letterInline(m[6], site) };
    else if (m[7] !== undefined) piece = { kind: 'italic', parts: letterInline(m[7], site) };
    else if (m[8] !== undefined) {
      taken = addressEnd(m[8]);
      const address = m[8].slice(0, taken);
      piece = ours(address, site) ? { kind: 'link', href: address, parts: [address] } : null;
    } else piece = { kind: 'break' };
    say(text.slice(last, m.index));
    if (piece) out.push(piece);
    else say(m[0].slice(0, taken));
    last = m.index + taken;
    // What follows a bare address cut short is read on from there.
    if (taken < m[0].length) { say(m[0].slice(taken)); last = m.index + m[0].length; }
  }
  say(text.slice(last));
  return out;
}

// The letter as its blocks, in order: { kind: 'h', level, parts },
// { kind: 'p', parts }, { kind: 'ul', items }, { kind: 'img', alt, src }
// and { kind: 'hr' }.
export function letterBlocks(markdown, site = 'https://papol.io') {
  const out = [];
  for (const raw of markdown.replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/)) {
    const chunk = raw.trim();
    if (!chunk) continue;
    const heading = /^(#{1,3})\s+(.*)$/s.exec(chunk);
    const picture = ONLY_PICTURE.exec(chunk);
    if (heading && !chunk.includes('\n')) out.push({ kind: 'h', level: heading[1].length, parts: letterInline(heading[2], site) });
    else if (/^(-{3,}|\*{3,})$/.test(chunk)) out.push({ kind: 'hr' });
    else if (chunk.split('\n').every((line) => /^[-*]\s+/.test(line))) out.push({ kind: 'ul', items: chunk.split('\n').map((line) => letterInline(line.replace(/^[-*]\s+/, ''), site)) });
    else if (picture && safeUrl(picture[2])) out.push({ kind: 'img', alt: picture[1], src: picture[2] });
    else out.push({ kind: 'p', parts: letterInline(chunk, site) });
  }
  return out;
}

// The letter under its subject on a page: its own title, when it opens
// with one, is the line already above it, so the blocks start after it.
export function letterBody(markdown, site) {
  const blocks = letterBlocks(markdown, site);
  return blocks[0]?.kind === 'h' && blocks[0].level === 1 ? blocks.slice(1) : blocks;
}
