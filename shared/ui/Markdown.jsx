import React from 'react';
import { appPath } from '../appUrls.js';
import { shortLink } from '../markdownFormat.js';
import { isTag, tagKey, TAG_SOURCE } from '../digTags.js';
import { isPaperMention, mentionPattern } from '../mentions.js';

// A small Markdown subset for the prose a user writes — summaries and
// digs. It renders to React elements, never to HTML, so nothing typed in
// an edit box can inject markup: text is text, and the only tags that
// appear are the ones this file names.
//
// Supported: headings, bullet and numbered lists (nested), blockquotes,
// fenced code, rules, and the inline marks below. Anything unrecognised
// stays as the literal characters the user typed.

// Links are the one place a user's text reaches the browser as a URL, so
// the scheme is checked rather than trusted. A rejected href renders as
// plain text.
const SAFE_HREF = /^(?:https?:\/\/|mailto:|#|\/)/i;

// `named` is the pattern of the people the words name (mentions.js); with
// `tags`, a "#word" is read as a tag (digTags.js).
const inlineRe = (named, tags) =>
  new RegExp(
    [
      '`([^`]+)`', // 1: code
      '\\*\\*([^*]+)\\*\\*', // 2: bold
      '__([^_]+)__', // 3: bold
      '\\*([^*]+)\\*', // 4: italic
      '_([^_]+)_', // 5: italic
      '~~([^~]+)~~', // 6: strikethrough
      '\\[([^\\]]*)\\]\\(([^)\\s]+)\\)', // 7,8: link
      '(https?://[^\\s<]*[^\\s<.,:;"\')\\]])', // 9: bare URL
      `(${named ?? '(?!)'})`, // 10: a person named
      ...(tags ? [`(${TAG_SOURCE})`] : []), // 11: a tag
    ].join('|'),
    'gu'
  );

const link = (href, label, key, title) =>
  SAFE_HREF.test(href) ? (
    <a key={key} href={href} title={title} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  ) : (
    <React.Fragment key={key}>{label}</React.Fragment>
  );

// Newlines inside a paragraph are kept as breaks: a user who pressed
// Enter meant a new line, whatever Markdown's own rules say about it.
const withBreaks = (nodes, key) =>
  nodes.flatMap((node, i) =>
    typeof node !== 'string'
      ? [node]
      : node.split('\n').flatMap((part, j) =>
          j === 0
            ? [part]
            : [<br key={`${key}-br-${i}-${j}`} />, part]
        )
  );

// `ctx` is who the words name: the pattern that finds their names, and
// each name's person. A person named is a link to their nook. With
// `ctx.tagHref`, the words are a dig's own, read by its writer: a tag in
// them leads to their digs under it. For anyone else it is plain words.
function renderInline(text, key, ctx) {
  const re = inlineRe(ctx?.named, Boolean(ctx?.tagHref));
  const out = [];
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    const k = `${key}-i${m.index}`;
    // Underscores inside a word (snake_case, a DOI, a file name) are part
    // of the word, not emphasis; only a run standing on its own counts.
    if (
      (m[3] !== undefined || m[5] !== undefined) &&
      (/\w/.test(text[m.index - 1] || '') ||
        /\w/.test(text[m.index + m[0].length] || ''))
    ) {
      re.lastIndex = m.index + 1;
      continue;
    }
    if (m[11] !== undefined && !isTag(text, m.index, m[11])) {
      re.lastIndex = m.index + 1;
      continue;
    }
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[11] !== undefined)
      out.push(<a key={k} className="md-tag" href={ctx.tagHref(tagKey(m[11]))}>{m[11]}</a>);
    else if (m[1] !== undefined) out.push(<code key={k}>{m[1]}</code>);
    else if (m[2] !== undefined || m[3] !== undefined)
      out.push(<strong key={k}>{renderInline(m[2] ?? m[3], k, ctx)}</strong>);
    else if (m[4] !== undefined || m[5] !== undefined)
      out.push(<em key={k}>{renderInline(m[4] ?? m[5], k, ctx)}</em>);
    else if (m[6] !== undefined)
      out.push(<del key={k}>{renderInline(m[6], k, ctx)}</del>);
    // A paper named with "@" (mentions.js): its title, tinted as a name
    // is, leading to the paper in this window as any of Papol's own links.
    else if (m[8] !== undefined && isPaperMention(m[7], m[8]))
      out.push(<a key={k} className="md-mention is-paper" href={appPath(m[8])}>{m[7]}</a>);
    else if (m[8] !== undefined) out.push(link(m[8], renderInline(m[7], k, ctx?.tagHref ? { ...ctx, tagHref: null } : ctx), k));
    // An address with a card under the words is written short: the card
    // says what it leads to, and resting on it shows the whole of it.
    else if (m[9] !== undefined) out.push(ctx?.short?.has(m[9]) ? link(m[9], shortLink(m[9]), k, m[9]) : link(m[9], m[9], k));
    else if (m[10] !== undefined)
      out.push(<a key={k} className="md-mention" href={appPath(`/u/${ctx.people.get(m[10].slice(1))}`)}>{m[10]}</a>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return withBreaks(out, key);
}

const BULLET = /^[-*+]\s+(.*)$/;
const NUMBER = /^(\d+)[.)]\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;
const FENCE = /^```/;
const QUOTE = /^>\s?(.*)$/;

const indentOf = (line) => line.length - line.trimStart().length;

// One list, from the first item to the first line that is neither an item
// at this indent nor a continuation of one. Deeper items are handed back to
// parseBlocks inside their parent item, so nesting falls out of recursion.
function takeList(lines, start) {
  const base = indentOf(lines[start]);
  const ordered = NUMBER.test(lines[start].trim());
  const items = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      const next = lines[i + 1];
      if (next && next.trim() && indentOf(next) >= base) {
        i++;
        continue;
      }
      break;
    }
    const indent = indentOf(line);
    const body = line.trim();
    const match = ordered ? NUMBER.exec(body) : BULLET.exec(body);
    if (match && indent <= base) {
      items.push([ordered ? match[2] : match[1]]);
      i++;
    } else if (items.length && indent > base) {
      items[items.length - 1].push(line.slice(base + 1));
      i++;
    } else {
      break;
    }
  }
  return [{ type: 'list', ordered, items }, i];
}

function parseBlocks(lines) {
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const body = line.trim();

    if (!body) {
      i++;
    } else if (FENCE.test(body)) {
      const code = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i].trim())) code.push(lines[i++]);
      if (i < lines.length) i++;
      blocks.push({ type: 'code', text: code.join('\n') });
    } else if (RULE.test(body)) {
      blocks.push({ type: 'rule' });
      i++;
    } else if (HEADING.test(body)) {
      const [, hashes, text] = HEADING.exec(body);
      blocks.push({ type: 'heading', level: hashes.length, text });
      i++;
    } else if (QUOTE.test(body)) {
      const inner = [];
      while (i < lines.length && QUOTE.test(lines[i].trim()))
        inner.push(QUOTE.exec(lines[i++].trim())[1]);
      blocks.push({ type: 'quote', blocks: parseBlocks(inner) });
    } else if (BULLET.test(body) || NUMBER.test(body)) {
      const [list, next] = takeList(lines, i);
      blocks.push(list);
      i = next;
    } else {
      const para = [];
      while (i < lines.length) {
        const l = lines[i];
        const t = l.trim();
        if (
          !t ||
          FENCE.test(t) ||
          RULE.test(t) ||
          HEADING.test(t) ||
          QUOTE.test(t) ||
          BULLET.test(t) ||
          NUMBER.test(t)
        )
          break;
        para.push(t);
        i++;
      }
      blocks.push({ type: 'para', text: para.join('\n') });
    }
  }
  return blocks;
}

// Inside a list item a paragraph carries no <p> of its own: the item is
// already the block, and the extra tag only adds vertical space.
function renderBlocks(blocks, key, bare = false, ctx = null, tail = null) {
  return blocks.map((block, n) => {
    const k = `${key}-${n}`;
    const end = n === blocks.length - 1 ? tail : null;
    switch (block.type) {
      case 'heading': {
        const Tag = `h${Math.min(block.level + 3, 6)}`;
        return (
          <Tag key={k} className="md-heading">
            {renderInline(block.text, k, ctx)}
          </Tag>
        );
      }
      case 'rule':
        return <hr key={k} className="md-rule" />;
      case 'code':
        return (
          <pre key={k} className="md-code">
            <code>{block.text}</code>
          </pre>
        );
      case 'quote':
        return (
          <blockquote key={k} className="md-quote">
            {renderBlocks(block.blocks, k, false, ctx)}
          </blockquote>
        );
      case 'list': {
        const Tag = block.ordered ? 'ol' : 'ul';
        return (
          <Tag key={k} className="md-list">
            {block.items.map((item, m) => (
              <li key={`${k}-${m}`}>
                {renderBlocks(parseBlocks(item), `${k}-${m}`, true, ctx)}
              </li>
            ))}
          </Tag>
        );
      }
      default:
        return bare ? (
          <React.Fragment key={k}>{renderInline(block.text, k, ctx)}</React.Fragment>
        ) : (
          <p key={k}>{renderInline(block.text, k, ctx)}{end}</p>
        );
    }
  });
}

// `mentions` are the people the words name ({ uuid, name }), where the
// words are ones that can name people: a thread in the Lounge.
// `shortLinks` are the addresses written short: the links a card under
// the words already describes.
// `tagHref` says where a tag in the words leads, by its key: given only
// where the reader wrote the words and they are a dig's own.
// `tail` is drawn straight after the last word, on its line: in the last
// paragraph, or in a line of its own where the words end with anything else.
export default function Markdown({ text, className, mentions, shortLinks, tagHref = null, tail = null }) {
  if (!text) return null;
  const named = mentions?.length ? mentionPattern(mentions.map((m) => m.name)) : null;
  const short = shortLinks?.length ? new Set(shortLinks) : null;
  const ctx = named || short || tagHref ? { named, people: new Map((mentions ?? []).map((m) => [m.name, m.uuid])), short, tagHref } : null;
  const blocks = parseBlocks(String(text).replace(/\r\n?/g, '\n').split('\n'));
  return (
    <div className={className ? `md ${className}` : 'md'}>
      {renderBlocks(blocks, 'md', false, ctx, tail)}
      {tail && blocks.at(-1)?.type !== 'para' && <p>{tail}</p>}
    </div>
  );
}

// The one-line reminder that sits under an edit box, so the syntax is
// discoverable without a help page.
export function MarkdownHint() {
  return (
    <p className="md-hint">
      Markdown supported
    </p>
  );
}
