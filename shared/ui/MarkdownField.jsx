import React, { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { Annotation, Compartment, EditorSelection, EditorState, Prec, Transaction } from '@codemirror/state';
import { Decoration, EditorView, keymap, placeholder as emptyWords, ViewPlugin, WidgetType } from '@codemirror/view';
import { continueLine, unmarkLine } from '../markdownFormat.js';
import { markdownMarks } from '../markdownStyled.js';

// A box for writing Markdown that shows what the marks do as they are
// typed: `code` turns to code type at once, **bold** to bold, a # line to a
// heading, and the marks themselves stay, faint. What is typed is exactly
// what is saved; only its look changes. It stands where a <textarea> would
// and answers the same calls (value, focus, setSelectionRange).
//
// The writing itself is CodeMirror's: the caret, undo, composing in
// another script, and Return going on with the list or quote it is in, as
// a writing box does anywhere. The looks are this app's own
// (markdownStyled.js), drawn over the words.

// A paper named with "@": its title alone, in place of its link.
class Shown extends WidgetType {
  constructor(words, cls) { super(); this.words = words; this.cls = cls; }
  eq(other) { return other.words === this.words && other.cls === this.cls; }
  toDOM() {
    const span = document.createElement('span');
    span.className = this.cls;
    span.textContent = this.words;
    return span;
  }
  ignoreEvent() { return false; }
}

// The looks over the words, and of them those that stand for what they
// cover, which the caret passes and Backspace takes as one thing.
function looksOf(text, names, tags) {
  const looks = [];
  const whole = [];
  for (const { from, to, cls, show } of markdownMarks(text, names, { tags })) {
    if (show == null) { looks.push(Decoration.mark({ class: cls }).range(from, to)); continue; }
    const shown = Decoration.replace({ widget: new Shown(show, cls) }).range(from, to);
    looks.push(shown);
    whole.push(shown);
  }
  return { looks: Decoration.set(looks, true), whole: Decoration.set(whole, true) };
}

// A change from outside the box (its value set, a look that changed) and
// not the writer's: nobody is told of it.
const fromOutside = Annotation.define();

// Return goes on with the list or the quote it is in, and leaves it from
// an empty item; Backspace on a mark that opens a line takes the mark
// (markdownFormat.js). Only what differs is changed, so the rest keeps its
// place.
function put(view, before, next, userEvent) {
  let head = 0;
  while (head < before.length && head < next.text.length && before[head] === next.text[head]) head += 1;
  let tail = 0;
  while (tail < before.length - head && tail < next.text.length - head && before[before.length - 1 - tail] === next.text[next.text.length - 1 - tail]) tail += 1;
  view.dispatch({
    changes: { from: head, to: before.length - tail, insert: next.text.slice(head, next.text.length - tail) },
    selection: EditorSelection.range(next.start, next.end),
    userEvent,
    scrollIntoView: true,
  });
}
const inList = (change, userEvent) => (view) => {
  const { main } = view.state.selection;
  const before = view.state.doc.toString();
  const next = change({ text: before, start: main.from, end: main.to });
  if (!next) return false;
  put(view, before, next, userEvent);
  return true;
};
// The app's own keys, and a browser's, are not the editor's to take.
const KEYS = defaultKeymap.filter((binding) => !['Mod-Enter', 'Mod-i', 'Mod-/', 'Alt-A', 'Mod-[', 'Mod-]', 'Escape'].includes(binding.key));

// The box as it is laid out: the room, type and line are those of the
// element it stands in (.md-field), as they were a textarea's.
const LAYOUT = EditorView.theme({
  '&': { font: 'inherit', color: 'inherit', background: 'none' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { font: 'inherit', lineHeight: 'inherit', overflow: 'visible' },
  '.cm-content': { padding: '0', caretColor: 'currentColor' },
  '.cm-line': { padding: '0' },
  '.cm-placeholder': { color: 'var(--ink-faint)' },
});

const MarkdownField = forwardRef(function MarkdownField({
  value = '', onChange, onKeyDown, onFocus, onBlur, onPaste, placeholder, rows = 1, maxLength, autoFocus = false, className = '', name, id, style, mentionNames, tags = false,
  'aria-label': label, ...rest
}, ref) {
  const box = useRef(null);
  const editor = useRef(null);
  const text = useRef(value);
  // What the box is asked to do changes as its owner draws again; the
  // editor is made once, and reads these as they stand.
  const now = useRef({});
  now.current = { onChange, onKeyDown, onFocus, onBlur, onPaste, name, maxLength, mentionNames, tags };
  const namesKey = (mentionNames ?? []).join('\n');
  const said = useRef(new Compartment());

  // The editor lasts as long as the box. React, developing, ends every
  // effect once and starts it again; an editor ended with the caret in it
  // would lose the caret, and the box would be told it was left. So it is
  // ended a moment after it is let go, unless it is taken up again first.
  const ending = useRef(null);
  useLayoutEffect(() => {
    const letGo = () => { ending.current = setTimeout(() => { editor.current?.destroy(); editor.current = null; }); };
    clearTimeout(ending.current);
    if (editor.current) return letGo;
    const root = box.current;
    const drawn = ViewPlugin.fromClass(class {
      constructor(view) { this.draw(view); }
      update(update) { if (update.docChanged || update.transactions.some((tr) => tr.annotation(fromOutside) === 'look')) this.draw(update.view); }
      draw(view) { Object.assign(this, looksOf(view.state.doc.toString(), now.current.mentionNames, now.current.tags)); }
    }, {
      decorations: (plugin) => plugin.looks,
      provide: (plugin) => EditorView.atomicRanges.of((view) => view.plugin(plugin)?.whole ?? Decoration.none),
    });
    // No more than the box may hold: what would overfill it is cut to fit
    // where it is one piece typed or pasted, and otherwise not taken.
    const fits = EditorState.transactionFilter.of((tr) => {
      const most = now.current.maxLength;
      if (!tr.docChanged || !most || tr.newDoc.length <= most) return tr;
      const over = tr.newDoc.length - most;
      const pieces = [];
      tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => pieces.push({ from: fromA, to: toA, insert: inserted.toString() }));
      if (pieces.length !== 1 || pieces[0].insert.length <= over) return [];
      const [{ from, to, insert }] = pieces;
      const kept = insert.slice(0, insert.length - over);
      return [{ changes: { from, to, insert: kept }, selection: { anchor: from + kept.length }, userEvent: tr.annotation(Transaction.userEvent) }];
    });
    const told = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        const next = update.state.doc.toString();
        text.current = next;
        root.toggleAttribute('data-empty', !next);
        if (!update.transactions.every((tr) => tr.annotation(fromOutside))) {
          const { name: named, onChange: tell } = now.current;
          tell?.({ target: { name: named, value: next }, currentTarget: { name: named, value: next } });
        }
      }
    });
    // The box's owner hears a key before the editor does, as it did when
    // the box was the element typed in: the list under the caret takes its
    // arrows and Return, and ⌘↩ sends.
    const heard = Prec.highest(EditorView.domEventHandlers({
      keydown: (event) => {
        if (!('nativeEvent' in event)) event.nativeEvent = event;
        now.current.onKeyDown?.(event);
        return event.defaultPrevented;
      },
      paste: (event) => {
        now.current.onPaste?.(event);
        return event.defaultPrevented;
      },
      // A file dropped on the box is its owner's to attach, not words to write in.
      drop: (event) => [...(event.dataTransfer?.types ?? [])].includes('Files'),
      focus: (event) => { now.current.onFocus?.(event); },
      blur: (event) => { now.current.onBlur?.(event); },
    }));
    const view = new EditorView({
      parent: root,
      state: EditorState.create({
        doc: text.current,
        selection: { anchor: text.current.length },
        extensions: [
          heard,
          history(),
          Prec.high(keymap.of([{ key: 'Enter', run: inList(continueLine, 'input') }, { key: 'Backspace', run: inList(unmarkLine, 'delete.backward') }])),
          keymap.of([...historyKeymap, ...KEYS]),
          EditorView.lineWrapping,
          drawn,
          fits,
          told,
          LAYOUT,
          said.current.of([]),
        ],
      }),
    });
    editor.current = view;
    root.toggleAttribute('data-empty', !text.current);
    if (autoFocus) view.focus();
    return letGo;
  }, []);

  // What the box says of itself: its name to a reader, and its words when empty.
  useLayoutEffect(() => {
    editor.current.dispatch({
      effects: said.current.reconfigure([
        EditorView.contentAttributes.of({
          role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences',
          ...(label ? { 'aria-label': label } : {}), ...(id ? { id } : {}),
        }),
        placeholder ? emptyWords(placeholder) : [],
      ]),
    });
  }, [label, id, placeholder]);

  // Its label, pressed, puts the caret in it, as it would in a textarea.
  useLayoutEffect(() => {
    if (!id) return undefined;
    const named = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    const go = () => editor.current?.focus();
    named?.addEventListener('click', go);
    return () => named?.removeEventListener('click', go);
  }, [id]);

  // A value set from outside (the box emptied once a post is sent) is
  // drawn; the box's own changes are already there.
  useLayoutEffect(() => {
    if (value === text.current) return;
    const view = editor.current;
    const { main } = view.state.selection;
    const at = view.hasFocus ? [Math.min(main.anchor, value.length), Math.min(main.head, value.length)] : [value.length, value.length];
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      selection: { anchor: at[0], head: at[1] },
      annotations: fromOutside.of('value'),
      filter: false,
    });
  }, [value]);

  // Someone newly named is drawn so, the caret left where it is.
  const drawnFor = useRef(`${namesKey}\n${tags}`);
  useLayoutEffect(() => {
    if (drawnFor.current === `${namesKey}\n${tags}`) return;
    drawnFor.current = `${namesKey}\n${tags}`;
    editor.current.dispatch({ annotations: fromOutside.of('look') });
  }, [namesKey, tags]);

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
    const span = () => { const { main } = editor.current.state.selection; return [main.from, main.to]; };
    return {
      element: root,
      get value() { return text.current; },
      // Where the caret is in the words, and on the screen; null without it.
      get selection() { return editor.current?.hasFocus ? span() : null; },
      caretRect: () => {
        const view = editor.current;
        if (!view?.hasFocus) return null;
        return view.coordsAtPos(view.state.selection.main.head) ?? root.getBoundingClientRect();
      },
      focus: (options) => editor.current?.contentDOM.focus(options),
      blur: () => editor.current?.contentDOM.blur(),
      // A formatting button's change: `change` is told the words and the
      // selection and answers with both as they should now be. One step
      // of undo. With the caret elsewhere, the selection is the end.
      edit: (change) => {
        const view = editor.current;
        const before = text.current;
        const [start, end] = view.hasFocus ? span() : [before.length, before.length];
        const next = change({ text: before, start, end });
        if (!next || (now.current.maxLength && next.text.length > now.current.maxLength)) return;
        view.focus();
        put(view, before, next, 'input.format');
      },
      setSelectionRange: (start, end = start) => { if (editor.current?.hasFocus) editor.current.dispatch({ selection: EditorSelection.range(start, end) }); },
      scrollIntoView: (options) => root.scrollIntoView(options),
      getBoundingClientRect: () => root.getBoundingClientRect(),
      closest: (selector) => root.closest(selector),
      get style() { return root.style; },
      get scrollHeight() { return root.scrollHeight; },
      get clientHeight() { return root.clientHeight; },
    };
  }, []);

  return (
    <div
      ref={box}
      // Pressed on the room around its words, or asked for from code, the
      // box gives the caret to the words.
      tabIndex={-1}
      className={`md-field${className ? ` ${className}` : ''}`}
      style={style}
      onFocus={(event) => { if (event.target === box.current) editor.current?.focus(); }}
      onMouseDown={(event) => { if (event.target === box.current) { event.preventDefault(); editor.current?.focus(); } }}
      {...rest}
    />
  );
});

export default MarkdownField;
