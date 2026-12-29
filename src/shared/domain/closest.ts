// The name someone probably meant, for "did you mean".

/** How many letters to add, drop, change or swap with the next one to get from `a` to `b`. */
function distance(a: string, b: string): number {
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (same ? 0 : 1),
        swapped ? before[j - 2]! + 1 : Infinity,
      );
    }
    [before, row] = [row, next];
  }
  return row[b.length]!;
}

/** The nearest of `names` to `given`, or undefined when none is within `most` letters, a third of its own unless said. */
export function closest(
  given: string,
  names: readonly string[],
  most?: number,
): string | undefined {
  // A long word is near nothing, and measuring it would take its length times each name's.
  if (given.length > 40) return undefined;
  const near = names
    .map((name) => ({ name, away: distance(given.toLowerCase(), name.toLowerCase()) }))
    .filter(({ name, away }) => away <= (most ?? Math.max(1, Math.floor(name.length / 3))));
  return near.toSorted((a, b) => a.away - b.away)[0]?.name;
}

/** The set a name was to come from, said as the nearest one or, with none near, all of them. */
export function among(given: string, accepted: readonly string[]) {
  const suggestion = closest(given, accepted);
  return {
    accepted,
    ...(suggestion && { suggestion }),
    hint: suggestion ? `Did you mean "${suggestion}"?` : `There are: ${accepted.join(", ")}.`,
  };
}

/** What someone wrote, short enough to say back. */
export const clip = (text: string) =>
  text.length > 60 ? `${text.slice(0, 59).toWellFormed()}…` : text;
