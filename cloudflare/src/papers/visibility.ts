// Who sees what of a copy.
//
// The shelf says whether a copy is on display at all. The summary and the
// tags are their user's alone, always, on whatever shelf. The thought
// ("Why it matters") is told to the members of a project that holds the
// paper (membersCopies) and to nobody else. `thought_public`,
// `summary_public` and `tags_public` are still stored and synced, and
// nothing reads them.
//
// Fondness is shown with the copy, every one of them, and has no setting
// of its user's. `ratings_public` (the column left from when copies had
// three ratings) is still stored and synced, and nothing reads it.

import { type Row } from "../db";

export const NEW_COPY_VISIBILITY = { thought_public: 1, ratings_public: 1, summary_public: 0, tags_public: 0 };

// Whether others are shown how fond the copy's user is of the paper.
export function fondnessShown(copy: Row): boolean {
  return copy.rating_liking != null;
}

// How fond the copy's user is of the paper, as others are told it.
export function fondnessSaid(copy: Row): number | null {
  return fondnessShown(copy) ? (copy.rating_liking as number) : null;
}
