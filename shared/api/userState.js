import { jsonRequest, request } from '../httpClient.js';

// Changes to the small things a user's devices share: [{ kind, key, value, at }].
// Papol keeps, for each, the change made last.
export function sendUserState(changes) {
  return jsonRequest('/user-state', 'POST', { changes });
}

// Every hint the user has answered, and whose they are:
// { user_uuid, hints: [{ hint, dismissed, at }] }.
export function getUserHints() {
  return request('/user-hints');
}

// Hints dismissed or brought back: [{ hint, dismissed, at }]. Papol keeps,
// for each, the change made last.
export function sendUserHints(changes) {
  return jsonRequest('/user-hints', 'POST', { changes });
}

// Where the user left a paper: { key, value: { page, x, y, scale }, at }, or null.
export async function getUserPlace(sha256) {
  return (await request(`/user-state/place/${sha256}`)).state;
}
