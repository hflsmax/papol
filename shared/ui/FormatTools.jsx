import React from 'react';
import { linkSelection, prefixLines, wrapSelection } from '../markdownFormat.js';

/**
 * The buttons that put Markdown's marks in for whoever would rather press
 * one than type them, wherever words are written in the formatted box
 * (MarkdownField.jsx): a thread and a reply (ThreadComposer.jsx), a dig's
 * own words (Talk.jsx), and words being reworded (Said.jsx). `field` is
 * the ref of the box they write in. They stand in a toolbar whose presses
 * do not take the caret out of the box. Where room is short (a dig, words
 * reworded) they are folded behind one button, FormatToggle, and stand in
 * a row of their own once it is pressed.
 */

const icon = (paths) => <svg viewBox="0 0 24 24" aria-hidden="true">{paths}</svg>;
const TOOLS = [
  { key: 'bold', label: 'Bold', hint: '⌘B', mark: <b>B</b>, change: (at) => wrapSelection(at, '**', 'bold') },
  { key: 'italic', label: 'Italic', hint: '⌘I', mark: <i>I</i>, change: (at) => wrapSelection(at, '*', 'italic') },
  { key: 'strike', label: 'Strikethrough', mark: <s>S</s>, change: (at) => wrapSelection(at, '~~', 'struck') },
  { key: 'code', label: 'Code', mark: icon(<path d="m9 8-4 4 4 4m6-8 4 4-4 4" />), change: (at) => wrapSelection(at, '`', 'code') },
  { key: 'link', label: 'Link', hint: '⌘K', mark: icon(<><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>), change: linkSelection, gap: true },
  { key: 'bullet', label: 'Bulleted list', mark: icon(<><path d="M9.5 7h10m-10 5h10m-10 5h10" /><circle cx="5" cy="7" r="1" /><circle cx="5" cy="12" r="1" /><circle cx="5" cy="17" r="1" /></>), change: (at) => prefixLines(at, 'bullet'), gap: true },
  { key: 'number', label: 'Numbered list', mark: icon(<><path d="M10 7h9.5M10 12h9.5M10 17h9.5" /><path d="M4.3 5.6 5.6 5v4M4.2 13.6c.2-.8 2.2-.9 2.2.2 0 .9-2.2 1.6-2.2 2.700h2.3" /></>), change: (at) => prefixLines(at, 'number') },
  { key: 'quote', label: 'Quote', mark: icon(<><path d="M5 5v14" /><path d="M9.5 8h10m-10 4h10m-10 4h6" /></>), change: (at) => prefixLines(at, 'quote') },
];
const KEYS = { b: 'bold', i: 'italic', k: 'link' };

// ⌘B, ⌘I and ⌘K do what their buttons do. Answers whether the key was one of them.
export function formatKey(event, field) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return false;
  const tool = TOOLS.find((t) => t.key === KEYS[event.key.toLowerCase()]);
  if (!tool) return false;
  event.preventDefault();
  field.current?.edit(tool.change);
  return true;
}

export function FormatTools({ field }) {
  return TOOLS.map((tool) => (
    <button
      key={tool.key} type="button" className={`thread-composer-tool is-format${tool.gap ? ' has-gap' : ''}`}
      aria-label={tool.label} title={tool.hint ? `${tool.label} (${tool.hint})` : tool.label}
      onClick={() => field.current?.edit(tool.change)}
    >
      {tool.mark}
    </button>
  ));
}

// The bar's own @: it writes the "@" that names someone or a paper, set
// off from the word before it. `look` is what then offers the list.
export function MentionTool({ field, label, look }) {
  return (
    <button
      type="button" className="thread-composer-tool has-gap" aria-label={label} title={`${label} (@)`}
      onClick={() => { field.current?.edit(({ text, start, end }) => { const gap = start > 0 && !/\s/.test(text[start - 1]) ? ' @' : '@'; return { text: text.slice(0, start) + gap + text.slice(end), start: start + gap.length, end: start + gap.length }; }); look(); }}
    >
      {icon(<><circle className="is-open" cx="12" cy="12" r="3.6" /><path d="M15.6 8.4v5a2.4 2.4 0 0 0 4.8 0V12a8.4 8.4 0 1 0-3.3 6.7" /></>)}
    </button>
  );
}

// The one button the bar is folded behind: pressed, the buttons that
// format stand in a row of their own; pressed again, they are put away.
export function FormatToggle({ on, onToggle }) {
  return (
    <button type="button" className={`thread-composer-tool is-format is-format-toggle${on ? ' is-on' : ''}`} aria-label="Formatting" title="Formatting" aria-expanded={on} onClick={onToggle}>
      <span aria-hidden="true">Aa</span>
    </button>
  );
}
