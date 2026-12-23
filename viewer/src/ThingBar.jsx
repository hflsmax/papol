import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Avatar from '../../shared/ui/Avatar.jsx';
import ItemActions from '../../shared/ui/ItemActions.jsx';
import { newDigs, pinRead, TalkCard, TalkPin, useTalkHost } from '../../shared/ui/Talk.jsx';
import { subjectKey } from '../../shared/api/projects.js';
import { memberInk } from './project.js';

// Any annotation the reader can see can hold a dig — the project's with a
// project on, else the reader's own. Never one still being saved, which
// has no name yet. `digs` is what the viewer knows of them (App's
// pageProject): whose, the pins, and where a press should open.
// In a reading opened by link (`digs.given`) there is nobody to write one:
// only a mark its sharer dug holds anything.
const diggable = (digs, annotation) => Boolean(digs) && typeof annotation.uuid === 'string' && !annotation.uuid.startsWith('wet-')
  && (!digs.given || Boolean(digs.given[annotation.uuid]));

// Where the margin holds digs (a project on, and room for it), the dig
// opens there, from the thing as from its face: one card, in one place.
// Reading alone, or with no margin (a phone), it is a card of the pin's
// own, beside the thing.
export function DigPin({ digs, annotation, label, startOpen = false, reopen = null }) {
  if (!diggable(digs, annotation)) return null;
  const inMargin = digs.inMargin?.(annotation.uuid);
  return (
    <TalkPin
      projectUuid={digs.uuid}
      subject={{ annotation: annotation.uuid }}
      label={label}
      summary={digs.digs[annotation.uuid]}
      currentUser={digs.me}
      onChanged={digs.onDigChanged}
      size="sm"
      openOn={!inMargin && digs.landing?.annotation === annotation.uuid ? digs.landing.dig : null}
      startOpen={startOpen && !inMargin}
      reopen={reopen}
      unnamed
      quiet
      onPress={inMargin}
    />
  );
}

// Another member's thing is theirs, so it wears their face and nothing
// else: pressing the face opens the digs on it, where the spade would for
// the reader's own. The face wears no dot for news, as no face in the
// margin does (DigMargin.jsx).
function FaceDig({ digs, annotation, label, startOpen = false, reopen = null }) {
  const who = annotation.user;
  const uuid = annotation.uuid;
  const summary = digs?.digs[uuid];
  const openOn = digs?.landing?.annotation === uuid ? digs.landing.dig : null;
  const [open, setOpen] = useState(Boolean(openOn) || startOpen);
  const [asked, setAsked] = useState(openOn);
  const face = useRef(null);
  const key = subjectKey({ annotation: uuid });
  const inMargin = digs?.inMargin?.(uuid);
  const host = useTalkHost(face, open && !inMargin);
  // As the reader's own pin does: the thing reached for again brings a
  // closed card back.
  const reopened = useRef(reopen);
  useEffect(() => {
    if (reopened.current === reopen) return;
    reopened.current = reopen;
    if (reopen != null && !inMargin) setOpen(true);
  }, [reopen, inMargin]);
  const changed = useCallback((discussion, total) => {
    const next = discussion
      ? { uuid: discussion.uuid, dig_count: total?.digs ?? 1, post_count: total?.posts ?? discussion.posts.length, is_new: false, digs: total?.list }
      : { uuid: null, post_count: 0, is_new: false };
    digs?.onDigChanged?.(key, next, discussion);
  }, [key, digs]);
  const read = useCallback((dig) => { digs?.onDigChanged?.(key, pinRead(summary, dig)); }, [key, digs, summary]);
  return (
    <>
      <button
        ref={face}
        type="button"
        className={`thing-face${open ? ' is-open' : ''}`}
        style={{ '--who': memberInk(who) }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${who.display_name}: the digs on ${label}`}
        title={who.display_name}
        onClick={() => { if (inMargin) inMargin(); else setOpen(!open); }}
      >
        <Avatar user={who} className="mini-avatar" />
      </button>
      {host && createPortal(
        <TalkCard
          anchor={face}
          projectUuid={digs.uuid}
          subject={key}
          label={label}
          dig={asked}
          currentUser={digs.me}
          given={digs.given?.[uuid]}
          tucked
          unnamed
          news={newDigs(summary)}
          onRead={read}
          onChanged={changed}
          onClose={() => { setOpen(false); setAsked(null); face.current?.focus({ preventScroll: true }); }}
        />,
        host,
      )}
    </>
  );
}

// A friend's dig, open beside their ink or their anchor drawn for a visit
// (the paper opened from that dig on its jacket): the dig as the jacket
// shows it, read and posted in, standing where the mark is. The mark is
// not the reader's to pick, so the card stands by a place of its own, and
// a press anywhere else puts it away.
export function VisitingDig({ dig, currentUser, style, onClose }) {
  const at = useRef(null);
  const host = useTalkHost(at, true);
  const given = useMemo(() => ({ digs: [], discussion: dig }), [dig]);
  return (
    <>
      <span ref={at} className="visiting-dig-at" style={style} aria-hidden="true" />
      {host && createPortal(
        <TalkCard
          anchor={at} projectUuid={null} subject={`dig:${dig.uuid}`} label={dig.subject?.label ?? ''} dig={dig.uuid}
          currentUser={currentUser} single tucked only unnamed given={given} onClose={onClose}
        />,
        host,
      )}
    </>
  );
}

// The bar over an anchor, ink or clip picked out: one bar the same for all
// three. The reader's own: the dig first, always the spade, then what else
// can be done to it. Another member's: only their face, which opens the
// digs on it.
export default function ThingBar({ digs, annotation, label, actions = [], actionsLabel, startOpen = false, unseen = false, reopen = null, className = '', style }) {
  const can = diggable(digs, annotation);
  // A thing that brings its dig up by itself — picked out already dug,
  // reached for again, or just made to be dug — brings it up in the
  // margin where the margin holds digs, unless it holds it open already.
  const inMargin = can ? digs.inMargin?.(annotation.uuid) : null;
  const landed = can && digs.landing?.annotation === annotation.uuid ? digs.landing.dig : null;
  const bring = useRef(null);
  bring.current = (startOpen || landed) && inMargin && digs.marginKey !== annotation.uuid ? inMargin : null;
  useEffect(() => { bring.current?.(); }, [reopen, landed, Boolean(inMargin)]);
  const theirs = annotation.theirs && annotation.user;
  const dig = can && !theirs && <DigPin digs={digs} annotation={annotation} label={label} startOpen={startOpen} reopen={reopen} />;
  if (!dig && !(theirs && can) && !actions.length) return null;
  const stop = (event) => event.stopPropagation();
  return (
    <span
      className={`thing-bar${theirs ? ' is-theirs' : ''}${className ? ` ${className}` : ''}`}
      style={style}
      onPointerDown={stop}
      onPointerUp={stop}
      onClick={stop}
      onDoubleClick={stop}
    >
      {theirs && can && <FaceDig digs={digs} annotation={annotation} label={label} startOpen={startOpen} reopen={reopen} />}
      {/* `unseen`: the thing brings its dig up by itself when picked, so
          the spade is not shown; it stays in place, unseen, as what the
          dig's card stands beside. */}
      {dig && <span className={`thing-dig${unseen ? ' is-unseen' : ''}`} aria-hidden={unseen || undefined}>{dig}</span>}
      {actions.length > 0 && <ItemActions label={actionsLabel} placement="above-end" actions={actions} />}
    </span>
  );
}
