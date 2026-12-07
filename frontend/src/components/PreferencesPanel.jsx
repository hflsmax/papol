import React, { useState, useSyncExternalStore } from 'react';
import { updateProfile } from '../../../shared/api/account.js';
import { chooseTheme, readTheme, subscribeTheme } from '../../../shared/theme.js';
import { Select } from '../../../shared/ui/Select';

// Every choice a member makes about how Papol behaves for them, in one
// place: how it looks, who sees and finds them, and how often Papol
// emails them. Each is
// kept the moment it is chosen; there is nothing to save. How it looks is
// this device's (shared/theme.js); the rest are the account's.
//
// The emails a member chooses the frequency of, in the order shown, each
// with the frequencies it offers. Which of them this member has, and how
// often each is sent now, is the server's to say (`user.emails`): an
// admin has one more. What is always sent (a password reset, an
// announcement) has no row, and the button under the rows, which sets
// every one of them to Never, leaves it sent.
const OFTEN = { now: 'Immediately', daily: 'Every day', weekly: 'Every week', never: 'Never' };
const EVERY = ['now', 'daily', 'weekly', 'never'];
const SCHEDULED = ['daily', 'weekly', 'never'];
const EMAILS = [
  ['lounge_activity', 'Lounge activity', SCHEDULED],
  ['thread_activity', 'Your threads activity', EVERY],
  ['friend_request', 'Friend requests', EVERY],
  ['project_invitation', 'Project invitations', EVERY],
  ['feedback_report', 'Feedback reports', EVERY],
];

export default function PreferencesPanel({ user, onUserUpdated }) {
  const emails = user.emails ?? {};
  const mine = EMAILS.map(([kind]) => kind).filter((kind) => kind in emails);
  const allOff = mine.every((kind) => emails[kind] === 'never');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // Also changed under the viewer's gear, perhaps in another tab.
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => 'system');

  const keep = async (change) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { onUserUpdated(await updateProfile(change)); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  // A choice and its dropdown, as "On this Mac" sets its own.
  const choice = (id, label, on, yes, no, change) => (
    <div className="local-setting-row preferences-row">
      <label htmlFor={id}><strong>{label}</strong></label>
      <Select
        id={id} value={on ? 'on' : 'off'} disabled={busy} onChange={(value) => keep(change(value === 'on'))}
        options={[{ value: 'on', label: yes }, { value: 'off', label: no }]}
      />
    </div>
  );

  return (
    <div className="preferences-panel">
      {error && <div className="error" role="alert">{error}</div>}
      <section className="panel preferences-block" aria-labelledby="preferences-appearance">
        <h2 className="panel-title" id="preferences-appearance">Appearance</h2>
        <div className="local-setting-row preferences-row">
          <label htmlFor="preference-theme"><strong>Theme</strong></label>
          <Select
            id="preference-theme" value={theme} onChange={chooseTheme}
            options={[
              { value: 'system', label: 'Same as system' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </div>
      </section>
      <section className="panel preferences-block" aria-labelledby="preferences-privacy">
        <h2 className="panel-title" id="preferences-privacy">Privacy</h2>
        {choice('preference-email', 'My email on my nook', Boolean(user.email_public), 'Shown', 'Hidden', (on) => ({ email_public: on }))}
        {choice('preference-findable', 'People searching my name', user.findable ?? true, 'Can find me', 'Cannot find me', (on) => ({ findable: on }))}
      </section>
      <section className="panel preferences-block" aria-labelledby="preferences-email">
        <h2 className="panel-title" id="preferences-email">Email</h2>
        {EMAILS.filter(([kind]) => mine.includes(kind)).map(([kind, label, offered]) => (
          <div className="local-setting-row preferences-row" key={kind}>
            <label htmlFor={`preference-email-${kind}`}><strong>{label}</strong></label>
            <Select
              id={`preference-email-${kind}`} value={emails[kind]} disabled={busy} onChange={(often) => keep({ emails: { [kind]: often } })}
              options={offered.map((often) => ({ value: often, label: OFTEN[often] }))}
            />
          </div>
        ))}
        {/* Every email above to Never at once; each is put back from its own
            dropdown. */}
        {mine.length > 0 && (
          <div className="local-setting-row preferences-row preferences-email-all">
            <span id="preference-email-all-label"><strong>All automatic emails</strong></span>
            <button type="button" id="preference-email-all" aria-describedby="preference-email-all-label" disabled={busy || allOff} onClick={() => keep({ emails: Object.fromEntries(mine.map((kind) => [kind, 'never'])) })}>
              {allOff ? 'Unsubscribed' : 'Unsubscribe from all'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
