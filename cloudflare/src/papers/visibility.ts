// Who sees what of a copy.
//
// The shelf says whether a copy is on display at all. Within a copy on
// display, each of two fields answers for itself: the thought and the
// summary. A new copy starts as every copy did before the fields had a
// say — thought shown, summary kept. Tags are their user's alone, always:
// `tags_public` is still stored and synced, and nothing reads it.
//
// Fondness is shown with the copy, and has no setting of its user's:
// `ratings_public` (the column left from when copies had three ratings)
// says only whether it was said since fondness came to be shown. One said
// before that, when the heart read "Only you see this", was marked kept
// back (migration 0076) and stays so until its user says it again.

import { type Row } from "../db";

export const FIELD_VISIBILITY = ["thought_public", "summary_public", "tags_public"] as const;

export const NEW_COPY_VISIBILITY = { thought_public: 1, ratings_public: 1, summary_public: 0, tags_public: 0 };

// The fields of a copy on display that its user has let be seen. A field
// kept back is null, as though it had never been written: nobody else can
// tell a private thought from no thought.
export function shownFields(copy: Row) {
  return {
    thought: copy.thought_public ? (copy.thought as string | null) ?? null : null,
    summary: copy.summary_public ? (copy.summary as string | null) ?? null : null,
    fondness: fondnessShown(copy) ? (copy.rating_liking as number) : null,
  };
}

// Whether others are shown how fond the copy's user is of the paper.
export function fondnessShown(copy: Row): boolean {
  return copy.rating_liking != null && Boolean(copy.ratings_public);
}

// The four settings as the owner's own paper states them.
export function visibilityOut(copy: Row) {
  return Object.fromEntries(FIELD_VISIBILITY.map((field) => [field, Boolean(copy[field])])) as Record<(typeof FIELD_VISIBILITY)[number], boolean>;
}
