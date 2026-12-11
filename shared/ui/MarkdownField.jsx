import React, { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { styledMarkdown } from '../markdownStyled.js';
import { mentionDeletion, mentionInsertAt, mentionStep } from '../mentions.js';

// A box for writing Markdown that shows what the marks do as they are
// typed: `code` turns to code type at once, **bold** to bold, a # line to a
// heading, and the marks themselves stay, faint. What is typed is exactly
// what is saved; only its look changes. It stands where a <textarea> would
// and answers the same calls (value, focus, setSelectionRange).
//
// A textarea can only show plain text, so this is an editable element that
// is given its words back, styled, after every change, with the caret put
// back where it was. Because the page's own undo cannot follow that, the
// box keeps its own.

// The words in the box, whatever the browser has done to it: text as it
// stands, a line break for each <br> it added (not the one kept at the end
// so a last empty line shows), and a break before each block it split off.
function textOf(root) {
  let out = '';
  const walk = (node) => {
    node.childNodes.forEach((child, i) => {
      if (child.nodeType === Node.TEXT_NODE) out += child.data;
      else if (child.nodeName === 'BR') { if (!child.dataset.end) out += '\n'; }
      else {
        const block = /^(DIV|P)$/.test(child.nodeName);
        if (block && i > 0 && !out.endsWith('\n')) out += '\n';
        walk(child);
      }
    });
  };
  walk(root);
  return out;
}

// Where a point in the box falls in its words, and back.
function offsetOf(root, node, offset) {
  const range = document.createRange();
  range.selectNodeContents(root);
  try { range.setEnd(node, offset); } catch { return 0; }
  const holder = document.createElement('div');
  holder.appendChild(range.cloneContents());
  return textOf(holder).length;
}

function pointAt(root, target) {
  let left = target;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  let lastNode = null;
  while (node) {
    if (left <= node.data.length) return [node, left];
    left -= node.data.length;
    lastNode = node;
    node = walker.nextNode();
  }
  return lastNode ? [lastNode, lastNode.data.length] : [root, 0];
}

function selectionIn(root) {
  const sel = window.getSelection();
  if (!sel?.rangeCount || !root.contains(sel.anchorNode)) return null;
  const a = offsetOf(root, sel.anchorNode, sel.anchorOffset);
  const f = offsetOf(root, sel.focusNode, sel.focusOffset);
  return [Math.min(a, f), Math.max(a, f)];
}

function select(root, start, end = start) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  const [sNode, sOff] = pointAt(root, start);
  const [eNode, eOff] = pointAt(root, end);
  range.setStart(sNode, sOff);
  range.setEnd(eNode, eOff);
  sel.removeAllRanges();
  sel.addRange(range);
}

const paint = (root, text, names, tags) => {
  root.innerHTML = `${styledMarkdown(text, names, { tags })}<br data-end="1">`;
  if (text) root.removeAttribute('data-empty');
  else root.setAttribute('data-empty', '');
};

const MarkdownField = forwardRef(function MarkdownField({
  value = '', onChange, onKeyDown, onFocus, onBlur, onPointerDown, placeholder, rows = 1, maxLength, autoFocus = false, className = '', name, id, style, mentionNames, tags = false, ...rest
}, ref) {
  const box = useRef(null);
  const text = useRef(value);
  const history = useRef({ past: [], future: [], at: 0 });
  const composing = useRef(false);
  const editable = useRef('true');
  // The people the words may name (mentions.js), each drawn as a mention.
  const names = useRef(mentionNames);
  names.current = mentionNames;
  const namesKey = (mentionNames ?? []).join('\n');
  // With `tags`, a "#word" is drawn as a tag: the box writes a dig's own words.
  const tagged = useRef(tags);
  tagged.current = tags;
  const draw = (root, words) => paint(root, words, names.current, tagged.current);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const tell = useCallback((next) => { onChange?.({ target: { name, value: next }, currentTarget: { name, value: next } }); }, [onChange, name]);

  // Records the words before a change, so undo can bring them back.
  // Typing in one run is one step.
  const remember = (kind) => {
    const h = history.current;
    const now = Date.now();
    const run = kind === 'type' && h.kind === 'type' && now - h.at < 1000;
    if (!run) h.past.push({ text: text.current, caret: selectionIn(box.current) ?? [text.current.length, text.current.length] });
    if (h.past.length > 200) h.past.shift();
    h.future = [];
    h.at = now;
    h.kind = kind;
  };

  const settle = (next, caret) => {
    const root = box.current;
    text.current = next;
    draw(root, next);
    if (caret) select(root, caret[0], caret[1]);
    tell(next);
  };

  // Puts `insert` in place of the selection, as typing or pasting would.
  const replace = (insert, kind) => {
    const root = box.current;
    let [start, end] = selectionIn(root) ?? [text.current.length, text.current.length];
    // Beside a paper named with "@", past the part of it that is out of sight.
    if (start === end) start = end = mentionInsertAt(text.current, start);
    let next = text.current.slice(0, start) + insert + text.current.slice(end);
    if (maxLength && next.length > maxLength) {
      const room = Math.max(0, maxLength - (text.current.length - (end - start)));
      next = text.current.slice(0, start) + insert.slice(0, room) + text.current.slice(end);
      insert = insert.slice(0, room);
    }
    remember(kind);
    settle(next, [start + insert.length, start + insert.length]);
  };

  const step = (from, to) => {
    const h = history.current;
    const entry = h[from].pop();
    if (!entry) return;
    h[to].push({ text: text.current, caret: selectionIn(box.current) ?? [0, 0] });
    h.kind = null;
    settle(entry.text, entry.caret);
  };

  // React's onBeforeInput is its own stand-in and hides inputType, so the
  // browser's event is listened to directly.
  const before = useRef(null);
  useLayoutEffect(() => {
    const root = box.current;
    const listen = (event) => before.current(event);
    root.addEventListener('beforeinput', listen);
    return () => root.removeEventListener('beforeinput', listen);
  }, []);

  useLayoutEffect(() => {
    const root = box.current;
    try { root.contentEditable = 'plaintext-only'; } catch { root.contentEditable = 'true'; }
    editable.current = root.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true';
    root.contentEditable = 'false';
    draw(root, text.current);
    if (autoFocus) { root.focus(); select(root, text.current.length); }
  }, []);

  // The box is editable only while it has the caret. An editable box at
  // rest lets the browser put the caret in it for a press anywhere near it,
  // on blank page around it, so it opens without being pressed.
  const wake = () => { if (box.current.contentEditable !== editable.current) box.current.contentEditable = editable.current; };
  const focused = (event) => {
    const root = box.current;
    wake();
    // Reached by Tab or from code, the caret goes to the end.
    if (!root.contains(window.getSelection()?.anchorNode)) select(root, text.current.length);
    onFocus?.(event);
  };
  const blurred = (event) => {
    box.current.contentEditable = 'false';
    onBlur?.(event);
  };

  // Its label, pressed, puts the caret in it, as it would in a textarea.
  useLayoutEffect(() => {
    if (!id) return undefined;
    const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    const go = () => box.current?.focus();
    label?.addEventListener('click', go);
    return () => label?.removeEventListener('click', go);
  }, [id]);

  // A value set from outside (the box emptied once a post is sent) is
  // drawn; the box's own changes are already there.
  useLayoutEffect(() => {
    if (value === text.current) return;
    const focused = document.activeElement === box.current;
    const caret = focused ? selectionIn(box.current) : null;
    text.current = value;
    draw(box.current, value);
    if (caret) select(box.current, Math.min(caret[0], value.length), Math.min(caret[1], value.length));
  }, [value]);

  // Someone newly named is drawn so, the caret left where it is.
  const drawnFor = useRef(namesKey);
  useLayoutEffect(() => {
    if (drawnFor.current === namesKey) return;
    drawnFor.current = namesKey;
    const root = box.current;
    const caret = document.activeElement === root ? selectionIn(root) : null;
    draw(root, text.current);
    if (caret) select(root, caret[0], caret[1]);
  }, [namesKey]);

  useLayoutEffect(() => {
    const root = box.current;
    if (rows <= 1) return;
    const css = getComputedStyle(root);
    const line = parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.4;
    const frame = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((sum, k) => sum + (parseFloat(css[k]) || 0), 0);
    root.style.minHeight = `${Math.round(rows * line + frame)}px`;
  }, [rows]);

  useImperativeHandle(ref, () => {
    const root = box.current;
    return {
      element: root,
      get value() { return text.current; },
      // Where the caret is in the words, and on the screen; null without it.
      get selection() { return selectionIn(root); },
      caretRect: () => {
        const sel = window.getSelection();
        if (!sel?.rangeCount || !root.contains(sel.anchorNode)) return null;
        const range = sel.getRangeAt(0).cloneRange();
        range.collapse(false);
        const [rect] = range.getClientRects();
        return rect ?? root.getBoundingClientRect();
      },
      // Asked for the caret while it already has it, no focus comes to wake it.
      focus: (options) => { wake(); root.focus(options); },
      blur: () => root.blur(),
      // A formatting button's change: `change` is told the words and the
      // selection and answers with both as they should now be. One step
      // of undo. With the caret elsewhere, the selection is the end.
      edit: (change) => {
        const [start, end] = selectionIn(root) ?? [text.current.length, text.current.length];
        const next = change({ text: text.current, start, end });
        if (!next || (maxLength && next.text.length > maxLength)) return;
        root.focus();
        history.current.kind = null;
        const h = history.current;
        h.past.push({ text: text.current, caret: [start, end] });
        h.future = [];
        text.current = next.text;
        draw(root, next.text);
        select(root, next.start, next.end);
        onChangeRef.current?.({ target: { name, value: next.text }, currentTarget: { name, value: next.text } });
      },
      setSelectionRange: (start, end) => { if (document.activeElement === root) select(root, start, end); },
      scrollIntoView: (options) => root.scrollIntoView(options),
      getBoundingClientRect: () => root.getBoundingClientRect(),
      closest: (selector) => root.closest(selector),
      get style() { return root.style; },
      get scrollHeight() { return root.scrollHeight; },
      get clientHeight() { return root.clientHeight; },
    };
  }, []);

  const beforeInput = (event) => {
    if (composing.current || event.isComposing) return;
    const type = event.inputType;
    if (type === 'historyUndo') { event.preventDefault(); step('past', 'future'); return; }
    if (type === 'historyRedo') { event.preventDefault(); step('future', 'past'); return; }
    if (type === 'insertParagraph' || type === 'insertLineBreak') { event.preventDefault(); replace('\n', 'break'); return; }
    if (type === 'insertText' && event.data != null) { event.preventDefault(); replace(event.data, 'type'); return; }
    if (type === 'insertFromPaste' || type === 'insertFromDrop' || type === 'insertReplacementText') {
      const data = event.dataTransfer?.getData('text/plain') ?? event.data;
      if (data != null) { event.preventDefault(); replace(data.replace(/\r\n?/g, '\n'), 'paste'); }
      return;
    }
    // A paper named with "@" goes whole, from either end of its title.
    if (type === 'deleteContentBackward' || type === 'deleteContentForward') {
      const caret = selectionIn(box.current);
      const cut = caret && caret[0] === caret[1] ? mentionDeletion(text.current, caret[0], type === 'deleteContentBackward') : null;
      if (cut) {
        event.preventDefault();
        if (cut[0] === cut[1]) return;
        remember('delete');
        settle(text.current.slice(0, cut[0]) + text.current.slice(cut[1]), [cut[0], cut[0]]);
        return;
      }
    }
    // Deleting, cutting and the like are left to the browser, then read back.
    remember(type.startsWith('delete') ? 'delete' : 'other');
  };

  const input = () => {
    if (composing.current) return;
    const root = box.current;
    const caret = selectionIn(root);
    let next = textOf(root);
    if (maxLength && next.length > maxLength) next = next.slice(0, maxLength);
    settle(next, caret);
  };

  before.current = beforeInput;

  const keyDown = (event) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.altKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) step('future', 'past'); else step('past', 'future');
    } else if (mod && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      step('future', 'past');
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !mod && !event.altKey && !event.shiftKey) {
      // An arrow steps over the part of a paper named that is out of sight.
      const caret = selectionIn(box.current);
      const from = caret && caret[0] === caret[1] ? mentionStep(text.current, caret[0], event.key === 'ArrowRight') : null;
      if (from != null) select(box.current, from);
    }
  };

  return (
    <div
      ref={box}
      id={id}
      role="textbox"
      aria-multiline="true"
      tabIndex={0}
      spellCheck
      suppressContentEditableWarning
      className={`md-field${className ? ` ${className}` : ''}`}
      style={style}
      data-placeholder={placeholder}
      onKeyDown={keyDown}
      onPointerDown={(event) => { wake(); onPointerDown?.(event); }}
      onFocus={focused}
      onBlur={blurred}
      onInput={input}
      onCompositionStart={() => { composing.current = true; remember('other'); }}
      onCompositionEnd={() => { composing.current = false; input(); }}
      {...rest}
    />
  );
});

export default MarkdownField;
