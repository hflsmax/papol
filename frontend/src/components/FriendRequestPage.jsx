import React, { useEffect, useState } from 'react';
import { acceptRequestByLink, declineRequestByLink, readRequestByLink } from '../../../shared/api/friends.js';
import Avatar from '../../../shared/ui/Avatar.jsx';
import { loadFriends } from '../friendsStore';
import { ROOM } from './Way';

const first = (user) => user.display_name?.split(' ')[0] ?? 'them';

// What two people keep in common, as one line: the first title or two by
// name, the rest counted.
export function commonLine(common = []) {
  if (!common.length) return '';
  const named = common.slice(0, 2).map((paper) => `“${paper.title}”`);
  const more = common.length - named.length;
  return `You both keep ${named.join(' and ')}${more > 0 ? ` and ${more} more ${more === 1 ? 'paper' : 'papers'}` : ''}.`;
}

// Where the link in a friend request's email lands: who asks, and the
// answer, given here by whoever followed the link, signed in or not. The
// link is the key, so nobody is asked for a password on the way to one
// button. A centred card, like the other one-decision pages.
export default function FriendRequestPage({ token, currentUser, onOpenLounge }) {
  const [request, setRequest] = useState(null);
  const [gone, setGone] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    readRequestByLink(token)
      .then((next) => { if (active) setRequest(next); })
      .catch((err) => {
        if (!active) return;
        if (err.status === 404) setGone(true);
        else setError(err.message);
      });
    return () => { active = false; };
  }, [token]);

  if (!request && !gone && error) return <div className="panel"><div className="error" role="alert">{error}</div></div>;
  if (!request && !gone) return null;

  const answer = (act, after) => async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      after(await act(token));
      // A member answering in their own Papol: its other pages hear of it.
      if (currentUser) loadFriends().catch(() => {});
    } catch (err) {
      if (err.status === 404) setGone(true);
      else setError(err.message);
    } finally { setBusy(false); }
  };

  const asker = request?.asker;
  return (
    <div className="project-invitation friend-request-page">
      <div className="panel project-invitation-card">
        <p className="kicker">Friend request</p>
        {gone ? (
          <>
            <h2>This request is no longer waiting</h2>
            <p className="hint project-invitation-note">It was answered already, or taken back.</p>
            <button type="button" className="primary full-width" onClick={onOpenLounge}>Open the {ROOM}</button>
          </>
        ) : (
          <>
            <div className="friend-request-who">
              <Avatar user={asker} className="friend-request-face" />
              <div>
                <h2>{asker.display_name}</h2>
                {asker.affiliation && <p className="meta project-invitation-meta">{asker.affiliation}</p>}
              </div>
            </div>
            {request.state === 'friends' ? (
              <>
                <p className="friend-request-said" role="status">You and {first(asker)} are friends now.</p>
                <p className="hint project-invitation-note">What {first(asker)} reads and makes of it shows in your {ROOM}.</p>
                <button type="button" className="primary full-width" onClick={onOpenLounge}>Open the {ROOM}</button>
              </>
            ) : declined ? (
              <p className="friend-request-said" role="status">Not now. {first(asker)} is not told.</p>
            ) : (
              <>
                <p className="friend-request-said">{first(asker)} asks to be friends with you on Papol.</p>
                <p className="hint project-invitation-note">
                  {commonLine(request.common)}{request.common.length ? ' ' : ''}
                  Friends see what each other reads and makes of it, in the {ROOM}.
                </p>
                {error && <div className="error" role="alert">{error}</div>}
                <button type="button" className="primary full-width" onClick={answer(acceptRequestByLink, setRequest)} disabled={busy}>
                  Accept
                </button>
                <button type="button" className="full-width friend-request-not-now" onClick={answer(declineRequestByLink, () => setDeclined(true))} disabled={busy} title={`${first(asker)} is not told`}>
                  Not now
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
