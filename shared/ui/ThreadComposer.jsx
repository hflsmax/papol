import React, { useEffect, useRef, useState } from 'react';
import appLimits from '../appLimits.js';
import { linkSelection, prefixLines, wrapSelection } from '../markdownFormat.js';
import { AttachedDraft, AttachTools, FileGlyph, useAttaching } from './Attaching.jsx';
import Face from './Face.jsx';
import MarkdownField from './MarkdownField.jsx';
import { useMentions } from './MentionPicker.jsx';

/**
 * The box the Lounge opens with, to start a thread from no paper, the box
 * under a thread, to reply in it, and the box under a dig, to post in it
 * (Talk.jsx). One box, so a reply is written as a thread is: `label`
 * names it, and `onSend` takes what was written ({ words, files,
 * mentions }) and answers when it is sent. `placeholder` is what the
 * empty box says, where that is shorter than its name. With `autoFocus`
 * it opens with the caret in it; `onLeft` is told when the caret leaves
 * it, and whether it was left empty.
 *
 * Words are written as Markdown and shown formatted as they are typed;
 * the bar under them puts the marks in for whoever would rather press a
 * button. Pictures and files are attached from the same bar, by pasting,
 * or by dropping them on the box (Attaching.jsx).
 *
 * A friend is named by typing "@" and picking from the list, or with the
 * bar's own @ (MentionPicker.jsx). `people` are who can be named here,
 * and `mentionLabel` what the bar's @ is called. The same @ names a paper:
 * one of the writer's own, or of `papers`, those the place itself holds.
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

export default function ThreadComposer({
  currentUser, onSend, people = [], label = 'Start a thread', sendLabel = 'Start the thread', filesNoun = 'A thread', className = '',
  placeholder = label, mentionLabel = 'Mention a friend', autoFocus = false, onLeft = null, papers,
}) {
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // At rest the box is one quiet line. It opens, with its bar, when the
  // caret goes in, and stays open while it holds anything.
  const [active, setActive] = useState(autoFocus);
  const field = useRef(null);
  const attaching = useAttaching({ noun: filesNoun, setError, onPicked: () => field.current?.focus() });
  const { files, storing, failed } = attaching;
  const mentions = useMentions(field, people, [], { me: currentUser?.uuid, papers });
  useEffect(() => { if (autoFocus) field.current?.focus({ preventScroll: true }); }, []);
  const ready = !busy && !storing && !failed && (words.trim() || files.length > 0);

  const send = async (event) => {
    event?.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await onSend({
        words: words.trim() || null, mentions: mentions.mentioned(words),
        files: attaching.sent(),
      });
      setWords('');
      attaching.clear();
      mentions.reset();
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const keyDown = (event) => {
    if (mentions.keyDown(event)) return;
    const mod = event.metaKey || event.ctrlKey;
    if (!mod || event.altKey) return;
    if (event.key === 'Enter') { send(event); return; }
    const tool = TOOLS.find((t) => t.key === KEYS[event.key.toLowerCase()]);
    if (tool && !event.shiftKey) { event.preventDefault(); field.current?.edit(tool.change); }
  };

  const open = active || Boolean(words) || files.length > 0 || Boolean(error);
  const left = (event) => {
    if (attaching.picking.current || event.currentTarget.contains(event.relatedTarget)) return;
    setActive(false);
    onLeft?.(!words && files.length === 0 && !error);
  };
  // The box grows downward as it opens and as things are attached: while
  // it is being written in, the page follows so its bar stays in reach.
  const form = useRef(null);
  useEffect(() => {
    const box = form.current;
    if (!open || !box?.contains(document.activeElement)) return;
    if (box.getBoundingClientRect().bottom > window.innerHeight - 12) box.scrollIntoView({ block: 'end', behavior: 'instant' });
  }, [open, files.length]);

  return (
    <form
      ref={form} className={`thread-composer${open ? ' is-open' : ''}${attaching.over ? ' is-over' : ''}${className ? ` ${className}` : ''}`} onSubmit={send} aria-label={label}
      onFocus={() => setActive(true)} onBlur={left} {...attaching.drop}
    >
      <div className="thread-composer-write">
        <Face user={currentUser} />
        <MarkdownField
          ref={field} rows={1} value={words} maxLength={appLimits.text.thread_words} placeholder={placeholder} aria-label={label}
          mentionNames={mentions.names}
          onChange={(event) => { setWords(event.target.value); mentions.look(); }} onKeyDown={keyDown} onPaste={attaching.pasted}
          onKeyUp={mentions.look} onClick={mentions.look}
        />
        {mentions.list}
        {!open && (
          <span className="thread-composer-cue" aria-hidden="true" onMouseDown={(event) => { event.preventDefault(); field.current?.focus(); }}>
            <svg viewBox="0 0 24 24"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z" /><path d="M14.5 6.5l3 3" /></svg>
          </span>
        )}
      </div>

      <AttachedDraft attaching={attaching} />

      {error && <div className="error" role="alert">{error}</div>}

      {open && (
      <div className="thread-composer-bar-row">
        {/* Pressing a button must not take the caret out of the box. */}
        <div className="thread-composer-tools" role="toolbar" aria-label="Formatting" onMouseDown={(event) => event.preventDefault()}>
          {TOOLS.map((tool) => (
            <button
              key={tool.key} type="button" className={`thread-composer-tool is-format${tool.gap ? ' has-gap' : ''}`}
              aria-label={tool.label} title={tool.hint ? `${tool.label} (${tool.hint})` : tool.label}
              onClick={() => field.current?.edit(tool.change)}
            >
              {tool.mark}
            </button>
          ))}
          {(people.length > 0 || currentUser?.uuid) && (
            <button
              type="button" className="thread-composer-tool has-gap" aria-label={currentUser?.uuid ? `${mentionLabel} or a paper` : mentionLabel} title={`${currentUser?.uuid ? `${mentionLabel} or a paper` : mentionLabel} (@)`}
              onClick={() => { field.current?.edit(({ text, start, end }) => { const gap = start > 0 && !/\s/.test(text[start - 1]) ? ' @' : '@'; return { text: text.slice(0, start) + gap + text.slice(end), start: start + gap.length, end: start + gap.length }; }); mentions.look(); }}
            >
              {icon(<><circle className="is-open" cx="12" cy="12" r="3.6" /><path d="M15.6 8.4v5a2.4 2.4 0 0 0 4.8 0V12a8.4 8.4 0 1 0-3.3 6.7" /></>)}
            </button>
          )}
          <AttachTools attaching={attaching} gap />
        </div>
        <button type="submit" className="talk-send" disabled={!ready} aria-label={sendLabel} title={storing ? 'Uploading…' : `${sendLabel} (⌘↩)`}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>
        </button>
      </div>
      )}
    </form>
  );
}

export { FileGlyph };
