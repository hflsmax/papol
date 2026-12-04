import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useDismiss } from '../useDismiss';

/** Papol's dropdown: one of a few things chosen from a list that drops
    under its field. Every "pick one" in the Desk, the viewer and the Mac
    app is this, so none of them is the browser's or the system's own menu,
    which look and behave differently on each.

    The field is a select-only combobox, as ARIA names it: the keyboard
    stays on the field and the list's current line is told through
    aria-activedescendant, so a screen reader says the field's label, its
    value, and each line walked over. A <label htmlFor> names it as it
    would a <select>.

    Keys, as a <select> has them: Down, Up, Enter or Space open the list;
    Down, Up, Home and End walk it; letters jump to the line they begin;
    Enter, Space or Tab choose; Escape puts the list away and nothing
    changes.

    `options` are `{ value, label, disabled? }`; `onChange` is given the
    chosen value itself, not an event. `renderOption(option)` draws a line
    (and the field's value) where it is more than its words. A place whose
    field is not a form field (a dig's phase is a pill) names its own dress
    in `buttonClassName`; the list and the keys stay the same. */
export function Select({
  id, value, options, onChange, disabled = false, className = '',
  buttonClassName = '', listClassName = '', renderOption,
  'aria-label': ariaLabel, 'aria-labelledby': ariaLabelledBy,
}) {
  const own = useId();
  const listId = `${id ?? own}-list`;
  const optionId = (index) => `${listId}-${index}`;
  const root = useRef(null);
  const button = useRef(null);
  const list = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState({ up: false, room: null });

  const chosen = options.findIndex((option) => option.value === value);
  const shown = options[chosen];

  const close = () => { setOpen(false); setActive(-1); typed.current = { text: '', at: 0 }; };
  useDismiss(open, root, close, { escape: false });
  useEffect(() => { if (disabled) close(); }, [disabled]);

  // Escape belongs to the open list before anything behind it: the dialog
  // the field sits in stays up.
  useEffect(() => {
    if (!open) return undefined;
    const key = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open]);

  // The list drops under the field, or rises over it where there is more
  // room above; either way it is no taller than the room it has.
  useLayoutEffect(() => {
    if (!open) return;
    const box = button.current.getBoundingClientRect();
    const below = window.innerHeight - box.bottom - 12;
    const above = box.top - 12;
    const wants = list.current.scrollHeight + 2;
    const up = wants > below && above > below;
    setPlace({ up, room: Math.max(120, Math.floor(up ? above : below)) });
  }, [open, options.length]);

  // The current line is kept in sight as it is walked to.
  useLayoutEffect(() => {
    if (!open || active < 0) return;
    const line = list.current?.children[active];
    if (!line) return;
    const box = list.current;
    if (line.offsetTop < box.scrollTop) box.scrollTop = line.offsetTop - 4;
    else if (line.offsetTop + line.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = line.offsetTop + line.offsetHeight - box.clientHeight + 4;
  }, [open, active, place.room]);

  const usable = (index) => options[index] && !options[index].disabled;
  const step = (from, by) => {
    for (let index = from + by; index >= 0 && index < options.length; index += by) if (usable(index)) return index;
    return usable(from) ? from : -1;
  };
  const first = () => step(-1, 1);
  const last = () => step(options.length, -1);
  const show = (at = usable(chosen) ? chosen : first()) => {
    if (disabled || !options.length) return;
    setOpen(true);
    setActive(at);
  };
  const choose = (index) => {
    close();
    if (!usable(index)) return;
    if (options[index].value !== value) onChange?.(options[index].value);
  };

  // Letters typed within half a second of each other are one word; a
  // single letter typed again walks on through the lines it begins.
  const jump = (letter) => {
    const now = Date.now();
    const text = (now - typed.current.at < 500 ? typed.current.text : '') + letter.toLowerCase();
    typed.current = { text, at: now };
    const same = [...text].every((each) => each === text[0]);
    const word = same ? text[0] : text;
    const from = open && active >= 0 ? active : chosen;
    const start = same ? from + 1 : Math.max(from, 0);
    for (let n = 0; n < options.length; n += 1) {
      const index = (start + n) % options.length;
      if (usable(index) && String(options[index].label).toLowerCase().startsWith(word)) { show(index); return; }
    }
  };

  const onKeyDown = (event) => {
    if (event.metaKey || event.ctrlKey) return;
    const { key } = event;
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') { event.preventDefault(); show(); }
      else if (key === 'Home') { event.preventDefault(); show(first()); }
      else if (key === 'End') { event.preventDefault(); show(last()); }
      else if (key.length === 1 && !event.altKey) { event.preventDefault(); jump(key); }
      return;
    }
    if (key === 'Tab') { choose(active); return; }
    if (key === 'ArrowUp' && event.altKey) { event.preventDefault(); choose(active); return; }
    if (key === 'ArrowDown') { event.preventDefault(); setActive(step(active, 1)); }
    else if (key === 'ArrowUp') { event.preventDefault(); setActive(active < 0 ? last() : step(active, -1)); }
    else if (key === 'Home' || key === 'PageUp') { event.preventDefault(); setActive(first()); }
    else if (key === 'End' || key === 'PageDown') { event.preventDefault(); setActive(last()); }
    else if (key === 'Enter' || (key === ' ' && Date.now() - typed.current.at >= 500)) { event.preventDefault(); choose(active); }
    else if (key.length === 1 && !event.altKey) { event.preventDefault(); jump(key); }
  };

  const draw = (option) => (renderOption ? renderOption(option) : option.label);

  return (
    <span ref={root} className={`papol-select${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}>
      <button
        ref={button} type="button" id={id} role="combobox" disabled={disabled}
        className={buttonClassName || 'papol-select-field'}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        aria-label={ariaLabel} aria-labelledby={ariaLabelledBy}
        // Safari leaves a pressed button unfocused; the keys must follow the press.
        onClick={() => { button.current?.focus(); if (open) close(); else show(); }}
        onKeyDown={onKeyDown}
        onBlur={() => { if (open) close(); }}
      >
        <span className="papol-select-value">{shown ? draw(shown) : ' '}</span>
        <svg className="papol-select-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
      </button>
      {open && (
        <div
          ref={list} id={listId} role="listbox" tabIndex={-1}
          className={`papol-select-list${place.up ? ' is-up' : ''}${listClassName ? ` ${listClassName}` : ''}`}
          style={place.room ? { maxHeight: `min(20rem, ${place.room}px)` } : undefined}
          aria-label={ariaLabel} aria-labelledby={ariaLabel ? undefined : ariaLabelledBy ?? id}
          // A press on the list must not take the keyboard off the field.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, index) => (
            <div
              key={String(option.value)} id={optionId(index)} role="option"
              aria-selected={index === chosen} aria-disabled={option.disabled || undefined}
              className={`papol-select-option${index === chosen ? ' is-on' : ''}${index === active ? ' is-active' : ''}`}
              onPointerMove={() => { if (usable(index) && active !== index) setActive(index); }}
              onClick={() => { choose(index); button.current?.focus(); }}
            >
              {draw(option)}
            </div>
          ))}
        </div>
      )}
    </span>
  );
}
