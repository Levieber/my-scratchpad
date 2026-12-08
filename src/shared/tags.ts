// What a tag is once stored, and editing a note's tags a few at a time.

/** Trimmed, lowercase, without blanks or repeats, in the order given. */
export const normTags = (tags: unknown): string[] =>
  Array.isArray(tags)
    ? [...new Set(tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))]
    : [];

/** `current` with `add` added (after it) and `remove` removed, compared as stored. */
export const editTags = (
  current: readonly string[],
  { add = [], remove = [] }: { add?: readonly string[]; remove?: readonly string[] },
): string[] => {
  const removed = new Set(normTags(remove));
  return normTags([...current, ...add]).filter((t) => !removed.has(t));
};
