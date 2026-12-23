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

/** The nearest of `names` to `given`, or undefined when none is within a third of its letters. */
export function closest(given: string, names: readonly string[]): string | undefined {
  // A long word is near nothing, and measuring it would take its length times each name's.
  if (given.length > 40) return undefined;
  const near = names
    .map((name) => ({ name, away: distance(given.toLowerCase(), name.toLowerCase()) }))
    .filter(({ name, away }) => away <= Math.max(1, Math.floor(name.length / 3)));
  return near.toSorted((a, b) => a.away - b.away)[0]?.name;
}
