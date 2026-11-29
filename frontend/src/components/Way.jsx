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
import { JACKET_TIP, LOUNGE_TIP, NOOK_TIP, isFeatureStateSet, setFeatureState } from '../../../shared/featureStates.js';

// A member's nook is the centre of Papol: Papol itself leads there, and
// every page is a trail back to it. Beside it sits, quietly, the one place
// where everyone else's work is: what my friends are reading.
export const ROOM = 'Lounge';
export const ROOM_PATH = '/lounge';

// The one bar over a signed-in member's pages on the web. On the left,
// Papol's mark and beside it the member's two places as one small switch
// of two glyphs, a house for My nook and people for the Lounge, each named
// when pointed at: the place they are in is the raised half, the other half
// leads to the other place and, for the Lounge, wears the gold dot when it
// has news (and, until the member has been told, a card saying friends'
// news is there: LoungeTip.jsx). Then the page's trail. On the right what
// is the member's own: the member, who wears the count of what has come
// for them, and for an admin Admin, on every page. A page names its own
// trail through InWay; `trail` is the one said for it when it names none.
// Before the member is known (their sign-in still being checked) the bar
// stands without them.
// `from` is where a jacket was opened from, when Papol's mark does not
// lead there (a friend's nook): a step back to it after the switch.
//
// The member is in one of two places, their nook or the Lounge, and the
// switch says which: its raised half, like Papol's mark, leads to the top
// of the place they are in, and its other half to the other one (My nook,
// in the Lounge, wears a card saying it is the way back until the member
// has been told: NookTip.jsx). `inLounge` is
// whether that place is the Lounge: the Lounge itself, a thread, someone
// else's nook, or a paper or board opened from the Lounge.
//
// `onJacket` is whether the page is a work's jacket: a paper, a board or a
// thread. There the mark is the way back to where the work was opened, and
// until the member has been told a card under it says so (JacketTip.jsx).
// It waits its turn behind the card under the switch, so the bar teaches
// one thing at a time, and is left out where the mark does not lead back
// (`from`: a friend's nook, which is named beside the switch).
export function WayBar({ user, route, trail = [], from = null, inLounge = route.page === 'room', onJacket = false, unreadCount = 0, roomNews = false }) {
  const jacketTip = Boolean(user) && onJacket && !from && isFeatureStateSet(inLounge ? NOOK_TIP : LOUNGE_TIP);
  return (
    <header className="way-bar">
      <nav className="way" aria-label="Where this is">
        <span className="way-home">
          {/* The bar's mark is the PNG drawn from favicon.svg, not the SVG
              itself: Safari drew the SVG's gradient P as solid black. */}
          <a className="way-mark" href={appPath(inLounge ? ROOM_PATH : '/')} title={inLounge ? ROOM : 'My nook'} onClick={jacketTip ? () => setFeatureState(JACKET_TIP, true) : undefined}><img src={appPath('/apple-touch-icon.png')} alt="Papol" width="28" height="28" /></a>
          <span className="way-places" role="group" aria-label="My places">
            <a className="way-place" href={appPath('/')} aria-current={inLounge ? undefined : 'true'} aria-label="My nook" title={inLounge ? 'Go to my nook' : 'My nook'} onClick={inLounge ? () => setFeatureState(NOOK_TIP, true) : undefined}>
              <Glyph name="nook" />
            </a>
            <a className="way-place" href={appPath(ROOM_PATH)} aria-current={inLounge ? 'true' : undefined} aria-label={roomNews && !inLounge ? `${ROOM}, with news` : ROOM} title={inLounge ? ROOM : `Go to the ${ROOM}`}>
              <Glyph name="room" />
              {roomNews && !inLounge && <NewsDot />}
            </a>
            {user && <LoungeTip here={inLounge} />}
            {user && inLounge && <NookTip />}
          </span>
        </span>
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
      {user?.is_admin && (
        <nav className="way-aside" aria-label="Elsewhere">
          <a href={appPath('/admin')} aria-current={route.page === 'admin' ? 'page' : undefined}>Admin</a>
        </nav>
      )}
      {user && <a
        className="way-self"
        href={appPath('/profile')}
        aria-current={route.page === 'profile' || route.page === 'inbox' ? 'page' : undefined}
        aria-label={unreadCount > 0 ? `${user.display_name}, ${unreadCount} unread` : user.display_name}
        title={user.display_name}
      >
        <Avatar user={user} className="nav-avatar" />
        {unreadCount > 0 && <span className="way-count way-self-count" aria-hidden="true">{unreadCount}</span>}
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
