import React, { createContext, useContext, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { appPath } from '../base';
import Avatar from './Avatar';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import Glyph from './DesktopGlyph';
import BackLink from '../../../shared/ui/BackLink.jsx';
import LoungeTip from './LoungeTip';
import NookTip from './NookTip';
import JacketTip from './JacketTip';
import { useAnnouncementsNew } from '../../../shared/useAnnouncementsNew.js';
import { useHintsKnown } from '../../../shared/useHintsKnown.js';
import { JACKET_TIP, LOUNGE_TIP, NOOK_TIP, isFeatureStateSet, setFeatureState } from '../../../shared/featureStates.js';

// A member's nook is the centre of Papol: Papol itself leads there, and
// every page is a trail back to it. Beside it sits, quietly, the one place
// where everyone else's work is: what my friends are reading.
export const ROOM = 'Lounge';
export const ROOM_PATH = '/lounge';

// The one bar over a signed-in member's pages on the web: the trail home
// on the left, and on the right the Lounge beside it, which wears
// the gold dot when it has news (and, until the member has been told, a
// card saying friends' news is there: LoungeTip.jsx), and the member, who
// wears the count of what has come for them (or, with nothing to count,
// the gold dot until they have opened their Announcements); an admin also finds Admin
// there, on every page. A page names its own trail through InWay;
// `trail` is the one said for it when it names none. Before the member is
// known (their sign-in still being checked) the bar stands without them.
// `from` is where a jacket was opened from, when Papol's mark does not
// lead there (a friend's nook): a step back to it beside the mark, over the
// rail, so the jacket's title still starts where the page does.
//
// The member is in one of two places, their nook or the Lounge, and the bar
// says which by what it offers: Papol's mark leads to the top of the place
// they are in, and the button on the right to the other one (which, in the
// Lounge, wears a card saying it is the way back until the member has been
// told: NookTip.jsx). `inLounge` is
// whether that place is the Lounge: the Lounge itself, a thread, someone
// else's nook, or a paper or board opened from the Lounge.
//
// `onJacket` is whether the page is a work's jacket: a paper, a board or a
// thread. There the mark is the way back to where the work was opened, and
// until the member has been told a card under it says so (JacketTip.jsx).
// It waits its turn behind the card under the button on the right, so the
// bar teaches one thing at a time, and is left out where the mark does not
// lead back (`from`: a friend's nook, which is named beside the mark).
export function WayBar({ user, route, trail = [], from = null, inLounge = route.page === 'room', onJacket = false, unreadCount = 0, roomNews = false }) {
  // Looked at again once Papol has said which tips were answered.
  useHintsKnown();
  const [announcementsNew] = useAnnouncementsNew();
  const selfDot = Boolean(user) && announcementsNew && unreadCount === 0;
  const jacketTip = Boolean(user) && onJacket && !from && isFeatureStateSet(inLounge ? NOOK_TIP : LOUNGE_TIP);
  return (
    <header className="way-bar">
      <nav className="way" aria-label="Where this is">
        {/* The bar's mark is the PNG drawn from favicon.svg, not the SVG
            itself: Safari drew the SVG's gradient P as solid black. */}
        <a className="way-mark" href={appPath(inLounge ? ROOM_PATH : '/')} title={inLounge ? ROOM : 'My nook'} onClick={jacketTip ? () => setFeatureState(JACKET_TIP, true) : undefined}><img src={appPath('/apple-touch-icon.png')} alt="Papol" width="28" height="28" /></a>
        {from && (
          <BackLink className="way-from" href={from.href} onBack={from.onBack} title={`Back to ${from.label === 'Nook' ? 'the nook' : `the ${from.label}`}`}>
            <span className="way-from-chevron" aria-hidden="true">‹</span>{from.label}
          </BackLink>
        )}
        {jacketTip && <JacketTip lounge={inLounge} />}
        <span className="way-trail" id="way-slot" />
        <span className="way-trail way-default">
          {trail.map(({ path, label }) => <a key={path} href={appPath(path)}>{label}</a>)}
        </span>
      </nav>
      <nav className="way-aside" aria-label="Elsewhere">
        {user?.is_admin && <a href={appPath('/admin')} aria-current={route.page === 'admin' ? 'page' : undefined}>Admin</a>}
        <span className="way-room-anchor">
          {inLounge ? (
            <a className="way-room is-nook" href={appPath('/')} onClick={() => setFeatureState(NOOK_TIP, true)}>
              <Glyph name="nook" />
              <span className="way-room-word">My nook</span>
            </a>
          ) : (
            <a className="way-room" href={appPath(ROOM_PATH)}>
              <Glyph name="room" />
              <span className="way-room-word">{ROOM}</span>
              {roomNews && <NewsDot />}
            </a>
          )}
          {user && <LoungeTip here={inLounge} />}
          {user && inLounge && <NookTip />}
        </span>
      </nav>
      {user && <a
        className="way-self"
        href={appPath('/profile')}
        aria-current={route.page === 'profile' || route.page === 'inbox' ? 'page' : undefined}
        aria-label={unreadCount > 0 ? `${user.display_name}, ${unreadCount} unread` : selfDot ? `${user.display_name}, new in Announcements` : user.display_name}
        title={user.display_name}
      >
        <Avatar user={user} className="nav-avatar" />
        {unreadCount > 0 && <span className="way-count way-self-count" aria-hidden="true">{unreadCount}</span>}
        {selfDot && <NewsDot />}
      </a>}
      {!user && <span className="way-self is-unknown" aria-hidden="true"><span className="nav-avatar" /></span>}
    </header>
  );
}

// Whether this page is drawn under the bar: a signed-in member on the web.
export const WayShown = createContext(false);

// What a page puts on the bar's line: its title and the controls beside it,
// or the steps between Papol and the page. It takes the place of the bar's
// own guess. Where there is no bar (a visitor, the Mac app), or while the
// page is kept hidden behind another (`held`), it stays where the page put it.
export function InWay({ children, held = false }) {
  const shown = useContext(WayShown) && !held;
  const [slot, setSlot] = useState(null);
  useLayoutEffect(() => { setSlot(shown ? document.getElementById('way-slot') : null); }, [shown]);
  if (!shown) return children;
  return slot ? createPortal(children, slot) : null;
}

// Where Papol's pages for visitors live once a member is signed in: at
// the foot of the page, out of the way of the work.
// On a phone Feedback is here too (`onFeedback` opens it), in place of the
// button that floats over the page's corner on a wider window.
export function WayFoot({ macDownloadUrl, onFeedback = null }) {
  return (
    <footer className="way-foot">
      <a href={appPath('/about')}>About</a>
      <a href={macDownloadUrl} target="_blank" rel="noreferrer">Mac app</a>
      {onFeedback && <button type="button" className="way-foot-feedback" onClick={onFeedback} title="Report a bug or ask for a feature">Feedback</button>}
    </footer>
  );
}
