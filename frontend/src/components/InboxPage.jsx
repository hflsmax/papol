import React, { useEffect, useRef, useState } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import {
  getNotifications,
  markNotificationRead,
  markNotificationsRead,
  markNotificationsSeen,
} from '../../../shared/api/notifications.js';
import { keep, kept } from '../lastMember';
import { inboxWhen, inboxWhenFull } from '../inboxWhen';
import { appPath } from '../base';
import { friendActs, relationTo, useFriends } from '../friendsStore';
import { acceptAsk, acceptProjectInvitation, declineAsk, declineProjectInvitation } from '../../../shared/api/projects.js';

// The project an ask to join is about: its line leads there.
const askedProject = (n) => n.link.split('/').pop();

// What a line's link says it opens. An emoji set on something of the
// member's leads to the thing: a thread, a project's dig, or a dig on a
// paper's jacket.
function leadsTo(n) {
  if (n.link.startsWith('/thread/')) return 'Open the thread';
  if (n.kind?.startsWith('project_') || n.link.startsWith('/project/')) return 'Open the project';
  if (n.kind === 'dig_post' || n.kind === 'friend_dig' || n.kind === 'reaction') return 'Open the dig';
  return 'Open their nook';
}

const unreadIn = (notifications) => notifications.filter((x) => !x.read).length;

// What has come for a member, newest first, as a mail list: one line
// each, the gold dot on those not yet read, the day at the end. A line is
// read once the Inbox has shown it: it wears the dot for that visit, or
// until it is pressed, and comes back without it the next time. It never
// titles itself: on the web it is a tab of the member's own page, and on
// the Mac the window's toolbar says Inbox.
export default function InboxPage({ onUnread }) {
  const [data, setData] = useState(() => kept('inbox'));
  const [error, setError] = useState(null);
  const [expanded, setExpanded] = useState({}); // uuid -> bool
  // Read here while the list was being asked for again: an answer that
  // left before the click must not bring the dot back.
  const readHere = useRef(new Set());
  // The lines this visit found unread. The server is told they were seen,
  // so `read` is true for them from then on; the dot stays until they are
  // pressed or the Inbox is left.
  const [newHere, setNewHere] = useState(() => new Set());
  const isNew = (n) => !n.read || newHere.has(n.uuid);
  // A friend request is answered where it is read; whether it still
  // waits is what the member's friends say now, not what the list said.
  const friends = useFriends();
  const [answering, setAnswering] = useState(null);
  const [askError, setAskError] = useState(null);
  // The list as it stands when an answer comes back, not when it was pressed.
  const latest = useRef(data);
  latest.current = data;
  const answer = async (n, act) => {
    if (answering) return;
    setAnswering(n.uuid);
    setError(null);
    try {
      await act(n.actor.uuid);
      if (isNew(n)) { markNotificationRead(n.uuid).catch(() => {}); applyRead([n.uuid]); }
    } catch (e) { setError(e.message); } finally { setAnswering(null); }
  };
  // An ask to join a project the member keeps is answered here too. The
  // server takes an answered ask's line out; here it says what was done
  // until the list is read again.
  // An invitation to a project is answered the same way, by the invited.
  const answerAsk = async (n, act, answered) => {
    if (answering) return;
    setAnswering(n.uuid);
    setAskError(null);
    try {
      await act(askedProject(n), n.actor.uuid);
      readHere.current.add(n.uuid);
      setNewHere((was) => { const next = new Set(was); next.delete(n.uuid); return next; });
      const notifications = latest.current.notifications.map((x) => (x.uuid === n.uuid ? { ...x, read: true, waiting: false, answered } : x));
      setData({ notifications });
      onUnread(unreadIn(notifications));
    } catch (e) { setAskError({ uuid: n.uuid, message: e.message }); } finally { setAnswering(null); }
  };

  useEffect(() => {
    if (data) keep('inbox', data);
  }, [data]);

  useEffect(() => {
    getNotifications()
      .then((fresh) => {
        const unread = fresh.notifications.filter((x) => !x.read && !readHere.current.has(x.uuid)).map((x) => x.uuid);
        if (fresh.notifications.length && unread.length) {
          setNewHere((was) => new Set([...was, ...unread]));
          // The newest line shown: a line that comes after it is not read.
          markNotificationsSeen(fresh.notifications[0].uuid).catch(() => {});
        }
        setData({ notifications: fresh.notifications.map((x) => ({ ...x, read: true })) });
        onUnread(0);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="error" role="alert">{error}</div>;
  if (!data) return <div className="loading"><Working label="Loading inbox…" /></div>;

  const applyRead = (ids) => {
    ids.forEach((id) => readHere.current.add(id));
    setNewHere((was) => new Set([...was].filter((id) => !ids.includes(id))));
    const notifications = data.notifications.map((x) =>
      ids.includes(x.uuid) ? { ...x, read: true } : x
    );
    setData({ notifications });
    onUnread(unreadIn(notifications));
  };

  const handleClick = (n) => {
    if (isNew(n)) {
      markNotificationRead(n.uuid).catch(() => {});
      applyRead([n.uuid]);
    }
    setExpanded((e) => ({ ...e, [n.uuid]: !e[n.uuid] }));
  };

  const handleMarkAll = async () => {
    markNotificationsRead().catch(() => {});
    applyRead(data.notifications.map((x) => x.uuid));
  };

  if (data.notifications.length === 0) return <p className="inbox-empty">No notifications yet.</p>;

  return (
    <div className="inbox">
      {data.notifications.some(isNew) && (
        <div className="inbox-head">
          <button type="button" className="inbox-read-all" onClick={handleMarkAll}>
            Mark all as read
          </button>
        </div>
      )}
      <ul className="notification-list">
        {data.notifications.map((n) => (
          <li
            key={n.uuid}
            className={`notification-item${isNew(n) ? ' unread' : ''}${expanded[n.uuid] ? ' is-open' : ''}`}>
            {/* A real button, so a notification can be reached and opened
                from the keyboard, not only clicked. */}
            <button
              type="button"
              className="notification-toggle"
              aria-expanded={Boolean(expanded[n.uuid])}
              onClick={() => handleClick(n)}
            >
              <span className="notification-mark">
                {isNew(n) && <><span className="news-dot" aria-hidden="true" /><span className="visually-hidden">New: </span></>}
              </span>
              <span className="notification-content">{n.content}</span>
              <time className="notification-date" dateTime={n.created_at} title={inboxWhenFull(n.created_at)}>
                {inboxWhen(n.created_at)}
              </time>
            </button>
            {/* What the line leads to, beside it: an answer to give, or
                the place it is about. */}
            {n.kind === 'friend_request' && n.actor && (friends ? relationTo(friends, n.actor.uuid) === 'asked' : n.waiting) ? (
              <span className="notification-acts">
                {/* The same two buttons as on their nook. */}
                <span className="friend-button">
                  <button type="button" className="primary friend-accept" disabled={answering === n.uuid} onClick={() => answer(n, friendActs.accept)}>Accept</button>
                  <button type="button" className="friend-not-now" disabled={answering === n.uuid} onClick={() => answer(n, friendActs.decline)}>Not now</button>
                </span>
                <a className="notification-link" href={appPath(n.link)}>Their nook</a>
              </span>
            ) : n.kind === 'project_ask' && n.actor && (n.waiting || n.answered) ? (
              <span className="notification-acts">
                {n.waiting ? (
                  <span className="friend-button">
                    <button type="button" className="primary friend-accept" disabled={answering === n.uuid} onClick={() => answerAsk(n, acceptAsk, `${n.actor.display_name} is in the project now.`)}>Accept</button>
                    <button type="button" className="friend-not-now" disabled={answering === n.uuid} onClick={() => answerAsk(n, declineAsk, 'Not let in for now. You can still add them in the project’s Manage tab.')}>Not now</button>
                  </span>
                ) : <span className="notification-answered" role="status">{n.answered}</span>}
                <a className="notification-link" href={appPath(`/u/${n.actor.uuid}`)}>Their nook</a>
                <a className="notification-link" href={appPath(n.link)}>The project</a>
                {askError?.uuid === n.uuid && <span className="notification-error" role="alert">{askError.message}</span>}
              </span>
            ) : n.kind === 'project_invitation' && (n.waiting || n.answered) ? (
              <span className="notification-acts">
                {n.waiting ? (
                  <span className="friend-button">
                    <button type="button" className="primary friend-accept" disabled={answering === n.uuid} onClick={() => answerAsk(n, acceptProjectInvitation, 'You’re in the project now.')}>Accept</button>
                    <button type="button" className="friend-not-now" disabled={answering === n.uuid} onClick={() => answerAsk(n, declineProjectInvitation, 'Not joined for now.')}>Not now</button>
                  </span>
                ) : <span className="notification-answered" role="status">{n.answered}</span>}
                <a className="notification-link" href={appPath(n.link)}>The project</a>
                {askError?.uuid === n.uuid && <span className="notification-error" role="alert">{askError.message}</span>}
              </span>
            ) : n.link && expanded[n.uuid] ? (
              <span className="notification-acts">
                <a className="notification-link" href={appPath(n.link)}>{leadsTo(n)}</a>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
