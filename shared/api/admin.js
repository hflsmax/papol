import { jsonRequest, request } from '../httpClient.js';

// ---------- Admin ----------

export function adminListTables() {
  return request('/admin/tables');
}

export function adminGetTable(name) {
  return request(`/admin/tables/${name}`);
}

export function adminUpdateRow(name, pk, data) {
  return jsonRequest(`/admin/tables/${name}/rows/${encodeURIComponent(pk)}`, 'PUT', data);
}

export function adminDeleteRow(name, pk) {
  return request(`/admin/tables/${name}/rows/${encodeURIComponent(pk)}`, {
    method: 'DELETE',
  });
}

export function adminRunSql(query) {
  return jsonRequest('/admin/sql', 'POST', { query });
}

export function adminListFeedback() {
  return request('/admin/feedback');
}

export function adminSetFeedbackResolved(uuid, resolved) {
  return jsonRequest(`/admin/feedback/${uuid}`, 'PUT', { resolved });
}

export function adminSendMessage(content, userUuids = null) {
  return jsonRequest('/admin/messages', 'POST', {
    content,
    ...(userUuids == null ? {} : { user_uuids: userUuids }),
  });
}

export function adminListMessageRecipients() {
  return request('/admin/message-recipients');
}

export function adminSendAnnouncement(subject, body, { userUuids = null, test = false } = {}) {
  return jsonRequest('/admin/announcements', 'POST', {
    subject,
    body,
    test,
    ...(userUuids == null ? {} : { user_uuids: userUuids }),
  });
}

export function adminListEmails() {
  return request('/admin/emails');
}

export function adminListPendingEmails() {
  return request('/admin/emails/pending');
}

// The Lounge's emails as they would be sent now, a chunk of users at a
// time: asked again with the answer's `next` until it is null.
export function adminListPendingLoungeEmails(after = '') {
  return request(`/admin/emails/pending/lounge${after ? `?after=${encodeURIComponent(after)}` : ''}`);
}

export function adminGetEmail(id) {
  return request(`/admin/emails/${encodeURIComponent(id)}`);
}

export function adminListUsers({ activeDays, newDays } = {}) {
  const query = new URLSearchParams();
  if (activeDays) query.set('active_days', activeDays);
  if (newDays) query.set('new_days', newDays);
  const search = query.toString();
  return request(`/admin/users${search ? `?${search}` : ''}`);
}

// What Papol asked of the paid and the rate-limited services, by user.
export function adminGetUsage({ days } = {}) {
  return request(`/admin/usage${days ? `?days=${days}` : ''}`);
}

// Who may have reading aids prepared: the people the admin chose, and
// every project with whether it is chosen.
export function adminGetAids() {
  return request('/admin/aids');
}

export function adminSetAidsUser(uuid, chosen) {
  return jsonRequest(`/admin/aids/users/${uuid}`, 'PUT', { can_prepare_aids: chosen });
}

export function adminSetAidsProject(uuid, chosen) {
  return jsonRequest(`/admin/aids/projects/${uuid}`, 'PUT', { can_prepare_aids: chosen });
}

// Whether a paper put in a chosen project has its aids prepared unasked.
export function adminSetAidsProjectAuto(uuid, auto) {
  return jsonRequest(`/admin/aids/projects/${uuid}`, 'PUT', { aids_auto: auto });
}
