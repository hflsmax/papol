// Formatting and ordering rules for paper lists, shared by the website's nook
// and library pages and Papol macOS's list pane.

// A paper's authors are kept as a JSON list; an empty field is no authors.
export function authorList(authorsJson) {
  return authorsJson ? JSON.parse(authorsJson) : [];
}

// "Diffie, Hellman" for two authors or fewer, "Vaswani et al." beyond.
export function formatAuthors(authorsJson) {
  const authors = authorList(authorsJson);
  if (authors.length <= 2) return authors.join(', ');
  return `${authors[0]} et al.`;
}

export const newestFirst = (a, b) => new Date(b.created_at) - new Date(a.created_at);

// A nook's own order: the papers its user pinned first, and newest first
// among the pinned and among the rest.
// How fond a user is of a paper: a whole number of hearts up to this, or
// nothing said. The limit is the server's (`ratings` in app_limits.json).
export const FONDNESS_MAX = 5;
// A word for each step, said with its glyph where the steps are chosen.
export const FONDNESS_WORDS = [null, 'Fine', 'Good', 'Fond', 'Love', 'Adore'];
export const fondnessSaid = (fondness) => (fondness ? `${FONDNESS_WORDS[fondness]}, ${fondness} of ${FONDNESS_MAX}` : 'not said');

export const pinnedFirst = (a, b) => (Boolean(b.pinned) - Boolean(a.pinned)) || newestFirst(a, b);
