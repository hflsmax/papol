import React, { useEffect, useState } from 'react';
import { onAMac } from '../../../shared/macHandoff.js';
import Avatar from './Avatar';
import InboxPage from './InboxPage';
import ActivityPanel from './ActivityPanel.jsx';
import AnnouncementsPanel from './AnnouncementsPanel.jsx';
import ProfilePage from './ProfilePage';
import PreferencesPanel from './PreferencesPanel';
import MacAppPanel from './MacAppPanel';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import { useAnnouncementsNew } from '../../../shared/useAnnouncementsNew.js';

// Papol for Mac has its tab on a Mac alone (onAMac, macHandoff.js).
const VIEWS = [['activity', 'Activity'], ['inbox', 'Inbox'], ['announcements', 'Announcements'], ['preferences', 'Preferences'], ['account', 'Account'], ...(onAMac() ? [['mac', 'Papol for Mac']] : [])];

// A member's own page on the web, reached by their avatar: who they are,
// then one of what they have read, what has come for them, the
// announcements Papol emailed them (a tab that wears the gold dot until
// they have opened it once: useAnnouncementsNew.js),
// their preferences, their account and Papol for Mac. What they have read is first and opens by default; /inbox opens
// on what has come for them.
export default function YouPage({ user, unreadCount, onUnread, onUserUpdated, onLogout, onSync, initialView = 'activity' }) {
  const [view, setView] = useState(initialView);
  const [announcementsNew, announcementsOpened] = useAnnouncementsNew();
  useEffect(() => { if (view === 'announcements') announcementsOpened(); }, [view, announcementsNew, announcementsOpened]);
  const move = (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const at = VIEWS.findIndex(([v]) => v === view);
    const next = VIEWS[(at + step + VIEWS.length) % VIEWS.length][0];
    setView(next);
    e.currentTarget.parentElement.querySelector(`#you-tab-${next}`)?.focus();
  };
  return (
    <div className="you-page">
      <header className="you-head">
        <Avatar user={user} className="you-avatar" />
        <div className="you-who">
          <h2 className="you-name">{user.display_name}</h2>
          {user.affiliation && <p className="you-affiliation">{user.affiliation}</p>}
        </div>
        <button type="button" className="you-sign-out" onClick={onLogout}>Sign out</button>
      </header>
      <nav className="project-tabs you-tabs" role="tablist" aria-label="You">
        {VIEWS.map(([v, label]) => (
          <button
            key={v} type="button" role="tab" id={`you-tab-${v}`} aria-controls="you-view"
            aria-selected={view === v} tabIndex={view === v ? 0 : -1}
            className={`project-tab${view === v ? ' is-on' : ''}`}
            onClick={() => setView(v)} onKeyDown={move}
          >
            <span className="project-tab-label">{label}</span>
            {v === 'inbox' && unreadCount > 0 && (
              <span className="project-tab-new" aria-label={`${unreadCount} unread`}><span className="project-tab-label">{unreadCount}</span></span>
            )}
            {v === 'announcements' && announcementsNew && view !== v && <NewsDot />}
          </button>
        ))}
      </nav>
      <div className="you-view" id="you-view" role="tabpanel" aria-labelledby={`you-tab-${view}`}>
        {view === 'inbox' && <InboxPage onUnread={onUnread} />}
        {view === 'activity' && <ActivityPanel />}
        {view === 'announcements' && <AnnouncementsPanel />}
        {view === 'preferences' && <PreferencesPanel user={user} onUserUpdated={onUserUpdated} />}
        {view === 'mac' && <MacAppPanel />}
        {view === 'account' && (
          <ProfilePage user={user} withActivity={false} inTab onUserUpdated={onUserUpdated} onLogout={onLogout} onSync={onSync} />
        )}
      </div>
    </div>
  );
}
