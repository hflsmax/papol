import { request } from '../httpClient.js';

// ---------- Notifications ----------

export function getNotifications() {
  return request('/notifications');
}

export function markNotificationRead(uuid) {
  return request(`/notifications/${uuid}/read`, { method: 'POST' });
}

// The Inbox was opened and showed its lines down from this one, the
// newest: they are read from now on.
export function markNotificationsSeen(through) {
  return request('/notifications/seen', { method: 'POST', body: JSON.stringify({ through }) });
}

export function markNotificationsRead() {
  return request('/notifications/read', { method: 'POST' });
}

export function getPendingAdminMessages() {
  return request('/admin-messages/pending');
}

export function dismissAdminMessage(uuid) {
  return request(`/admin-messages/${uuid}/dismiss`, { method: 'POST' });
}

// Every announcement an admin emailed that is this member's to read,
// newest first, each as the letter was written (Markdown).
export function getAnnouncements() {
  return request('/announcements');
}
