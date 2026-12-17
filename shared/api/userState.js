import { jsonRequest, request } from '../httpClient.js';

// Where the user left papers: [{ sha256, page, x, y, scale, at }]. Papol
// keeps, for each paper, the change made last.
export function sendReadingPlaces(changes) {
  return jsonRequest('/reading-places', 'POST', { changes });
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
  const { place } = await request(`/reading-places/${sha256}`);
  if (!place) return null;
  const { sha256: key, at, ...value } = place;
  return { key, value, at };
}
