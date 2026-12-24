// An announcement as the admin writes it, in Markdown, made into the two
// forms an email carries: HTML for mail apps that show it (pictures and
// all, set plainly), and plain text for the ones that don't. Only what a letter uses:
// headings, paragraphs, **bold**, *italics*, `code`, [links](url),
// ![pictures](url), a bare address on Papol's own site (a link too), bullet lists, --- rules and a line ending in \ for a
// line break. A plain-text announcement is a Markdown one with nothing
// marked, so it reads as before. The writer is the admin, but every
// character is escaped anyway: nothing typed can become markup.

export const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Only web addresses make links or pictures; anything else stays text.
const safeUrl = (url: string) => /^https?:\/\//i.test(url.trim());

// The words of a link or picture, which may hold one level of brackets
// ("Clicking [47] opens its card"), then its address.
const LABEL = String.raw`((?:[^\[\]]|\[[^\]]*\])*)`;
const PICTURE = new RegExp(String.raw`!\[${LABEL}\]\(((?:[^()\s]|\([^()\s]*\))+)\)`, "g");
const LINK = new RegExp(String.raw`\[${LABEL}\]\(((?:[^()\s]|\([^()\s]*\))+)\)`, "g");
const ONLY_PICTURE = new RegExp(String.raw`^!\[${LABEL}\]\(((?:[^()\s]|\([^()\s]*\))+)\)$`);

// Plain, as an email a person writes: Arial at the mail app's
// usual size, no background or card, headings only bold, links the usual
// blue, pictures unframed. Just enough to hold a column and a picture.
export const STYLE = {
  body: "margin:0;padding:16px;",
  sheet: "max-width:640px;font-family:Arial,Helvetica,sans-serif;"
    + "font-size:15px;line-height:1.5;color:#222222;",
  h1: "margin:0 0 12px;font-size:20px;line-height:1.3;font-weight:bold;",
  h2: "margin:24px 0 6px;font-size:16px;line-height:1.35;font-weight:bold;",
  h3: "margin:20px 0 4px;font-size:15px;line-height:1.4;font-weight:bold;",
  p: "margin:0 0 12px;",
  img: "display:block;max-width:100%;height:auto;margin:4px 0 16px;",
  a: "color:#1a5fb4;",
  code: "font-family:Menlo,Consolas,monospace;font-size:14px;",
  hr: "border:0;border-top:1px solid #dddddd;margin:20px 0;",
  ul: "margin:0 0 12px;padding-left:22px;",
};

// A web address written out bare, in text already escaped: it runs to the
// next space, bracket or quote. Before it in the pattern, what is passed
// over whole: a link or picture already made, and code.
const BARE = /<a\b[^>]*>.*?<\/a>|<img\b[^>]*>|<code\b[^>]*>.*?<\/code>|https?:\/\/[^\s<>]+/gis;

// Where a bare address ends: at an escaped quote or angle bracket, and
// before the punctuation of the sentence around it. A closing bracket
// stays only if the address opened it ("…/wiki/Lisp_(language)").
function addressEnd(found: string): number {
  let end = found.search(/&(?:quot|lt|gt);/);
  if (end < 0) end = found.length;
  for (;;) {
    const address = found.slice(0, end);
    const last = address[end - 1];
    const closes = ({ ")": "(", "]": "[", "}": "{" } as Record<string, string>)[last];
    if (/&amp;$/.test(address)) end -= 5;
    else if (/[.,;:!?'*_~’”»…]/.test(last)) end -= 1;
    else if (closes && address.split(last).length > address.split(closes).length) end -= 1;
    else return end;
  }
}

// Whether an address is one of Papol's own: on the site's host, or a
// host under it. The address is parsed as a mail app
// would, so "https://papol.io@elsewhere.test" is not.
function ours(address: string, site: string): boolean {
  try {
    const host = new URL(address.replace(/&amp;/g, "&")).hostname.toLowerCase();
    const home = new URL(site).hostname.toLowerCase();
    return host === home || host.endsWith(`.${home}`);
  } catch {
    return false;
  }
}

// Escaped text with every address on Papol's own site (`site`, its URL)
// made a link that can be clicked. An address anywhere else stays text,
// as whoever wrote it left it: Papol vouches only for its own pages.
export function linked(escaped: string, site: string): string {
  return escaped.replace(BARE, (found) => {
    if (found[0] === "<") return found;
    const end = addressEnd(found);
    const address = found.slice(0, end);
    if (!ours(address, site)) return found;
    return `<a href="${address}" style="${STYLE.a}">${address}</a>${found.slice(end)}`;
  });
}

// A line that names where it leads and ends in that address, one of
// Papol's own ("See and reply: https://papol.io/thread/…"), is its name as the
// link: the address is not shown. Any other line is as `linked` has it.
function named(escaped: string, site: string): string {
  const found = /^(.*\S): (https?:\/\/\S+)$/.exec(escaped);
  // An address followed by a full stop or a bracket is in a sentence, not a line's own.
  if (!found || addressEnd(found[2]) !== found[2].length || !ours(found[2], site)) return linked(escaped, site);
  return `<a href="${found[2]}" style="${STYLE.a}">${found[1]}</a>`;
}

// An email written as plain text, as the HTML a mail app shows: the same
// words and lines, every character escaped, Papol's own addresses links
// (a line's own address under its name, not written out: `named`). A
// line of dashes alone, as between the emails of a digest, is a rule.
export function textHtml(text: string, site: string): string {
  const body = text.replace(/\r\n?/g, "\n").trim().split(/\n\s*\n/).map((chunk) => {
    if (/^\s*-{3,}\s*$/.test(chunk)) return `<hr style="${STYLE.hr}">`;
    const lines = chunk.split("\n").map((line) => {
      const indent = /^[ \t]*/.exec(line)![0].length;
      return "&nbsp;".repeat(indent) + named(escape(line.slice(indent)), site);
    });
    return `<p style="${STYLE.p}">${lines.join("<br>")}</p>`;
  }).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>`
    + `<body style="${STYLE.body}"><div style="${STYLE.sheet}">${body}</div></body></html>`;
}

// Inline marks within one block of text, escaped first. An address of
// Papol's own written out bare is a link too.
function inline(text: string, site: string): string {
  let out = escape(text);
  out = out.replace(PICTURE, (whole, alt, url) =>
    safeUrl(url) ? `<img src="${url}" alt="${alt}" style="${STYLE.img}">` : whole);
  out = out.replace(LINK, (whole, label, url) =>
    safeUrl(url) ? `<a href="${url}" style="${STYLE.a}">${label}</a>` : whole);
  out = out.replace(/`([^`]+)`/g, (_, code) => `<code style="${STYLE.code}">${code}</code>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, "$1<em>$2</em>");
  return linked(out, site).replace(/\\\n/g, "<br>").replace(/\n/g, " ");
}

type Block = { kind: "h" | "p" | "hr" | "ul" | "img"; level?: number; text?: string; items?: string[] };

function blocks(markdown: string): Block[] {
  const out: Block[] = [];
  const chunks = markdown.replace(/\r\n?/g, "\n").trim().split(/\n\s*\n/);
  for (const raw of chunks) {
    const chunk = raw.trim();
    if (!chunk) continue;
    const heading = /^(#{1,3})\s+(.*)$/s.exec(chunk);
    if (heading && !chunk.includes("\n")) out.push({ kind: "h", level: heading[1].length, text: heading[2] });
    else if (/^(-{3,}|\*{3,})$/.test(chunk)) out.push({ kind: "hr" });
    else if (chunk.split("\n").every((line) => /^[-*]\s+/.test(line))) out.push({ kind: "ul", items: chunk.split("\n").map((line) => line.replace(/^[-*]\s+/, "")) });
    else if (ONLY_PICTURE.test(chunk)) out.push({ kind: "img", text: chunk });
    else out.push({ kind: "p", text: chunk });
  }
  return out;
}

export function letterHtml(markdown: string, site: string): string {
  const body = blocks(markdown).map((block) => {
    switch (block.kind) {
      case "h": {
        const tag = `h${block.level}`;
        return `<${tag} style="${STYLE[tag as "h1" | "h2" | "h3"]}">${inline(block.text!, site)}</${tag}>`;
      }
      case "hr": return `<hr style="${STYLE.hr}">`;
      case "ul": return `<ul style="${STYLE.ul}">${block.items!.map((item) => `<li>${inline(item, site)}</li>`).join("")}</ul>`;
      case "img": return inline(block.text!, site);
      default: return `<p style="${STYLE.p}">${inline(block.text!, site)}</p>`;
    }
  }).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>`
    + `<body style="${STYLE.body}"><div style="${STYLE.sheet}">${body}</div></body></html>`;
}

// The same letter for a mail app that shows no HTML: the marks taken off,
// a link's address after its words, and no pictures.
export function letterText(markdown: string): string {
  return blocks(markdown).map((block) => {
    const plain = (text: string) => text
      .replace(PICTURE, "")
      .replace(LINK, (_, label, url) => (label === url.replace(/^https?:\/\//, "") ? url : `${label} (${url})`))
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, "$1$2")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\\\n/g, "\n")
      .trim();
    switch (block.kind) {
      case "h": return plain(block.text!).toUpperCase();
      case "hr": return "—";
      case "ul": return block.items!.map((item) => `- ${plain(item)}`).join("\n");
      case "img": return "";
      default: return plain(block.text!);
    }
  }).filter(Boolean).join("\n\n");
}
