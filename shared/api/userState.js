import { jsonRequest, request } from '../httpClient.js';

// Changes to the small things a user's devices share: [{ kind, key, value, at }].
// Papol keeps, for each, the change made last.
export function sendUserState(changes) {
  return jsonRequest('/user-state', 'POST', { changes });
}

// Everything the user has answered or chosen:
// { user_uuid, preferences: [{ name, value, at }] }. A hint's value is
// true once dismissed and false when brought back; a choice's is its word.
export function getUserPreferences() {
  return request('/user-preferences');
}

// Preferences changed: [{ name, value, at }]. Papol keeps, for each, the
// change made last.
export function sendUserPreferences(changes) {
  return jsonRequest('/user-preferences', 'POST', { changes });
}

// Where the user left a paper: { key, value: { page, x, y, scale }, at }, or null.
export async function getUserPlace(sha256) {
  return (await request(`/user-state/place/${sha256}`)).state;
}
