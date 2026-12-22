import React, { useEffect, useRef, useState } from 'react';
import appLimits from '../appLimits.js';
import { AttachedDraft, AttachTools, FileGlyph, useAttaching } from './Attaching.jsx';
import Face from './Face.jsx';
import { formatKey, FormatTools, MentionTool } from './FormatTools.jsx';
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
    if (formatKey(event, field)) return;
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.altKey) send(event);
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
          <FormatTools field={field} />
          {(people.length > 0 || currentUser?.uuid) && (
            <MentionTool field={field} label={currentUser?.uuid ? `${mentionLabel} or a paper` : mentionLabel} look={mentions.look} />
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
