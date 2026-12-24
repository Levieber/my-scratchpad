// What a tag is once stored, and editing or merging a note's tags.
import { propertyOf } from "./properties";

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

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** First value per `name:value` property name. */
function propsOf(tags: readonly string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const tag of tags) {
    const p = propertyOf(tag);
    if (p && !map.has(p.name)) map.set(p.name, p.value);
  }
  return map;
}

/**
 * 3-way merge of normalized tags:
 * - Plain tags merge as a set diff (`base` -> `mine` / `theirs`: additions from either side are
 *   kept; removals from either side are applied).
 * - `name:value` properties merge per property name so disjoint edits survive; when both sides
 *   change the same property name to different values, `mine` wins without duplicating the prefix.
 */
export function mergeTags(
  base: readonly string[],
  mine: readonly string[],
  theirs: readonly string[],
): string[] {
  const b = normTags(base);
  const m = normTags(mine);
  const t = normTags(theirs);
  if (sameList(m, t) || sameList(t, b)) return m;
  if (sameList(m, b)) return t;

  const basePlain = new Set(b.filter((tag) => !propertyOf(tag)));
  const theirPlain = new Set(t.filter((tag) => !propertyOf(tag)));
  const theirRemovedPlain = new Set([...basePlain].filter((tag) => !theirPlain.has(tag)));

  const bProps = propsOf(b);
  const mProps = propsOf(m);
  const tProps = propsOf(t);

  const mergedPropValue = (name: string): string | undefined => {
    const bv = bProps.get(name);
    const mv = mProps.get(name);
    const tv = tProps.get(name);
    if (mv === tv || tv === bv) return mv;
    if (mv === bv) return tv;
    return mv;
  };

  const out: string[] = [];
  const emittedPlain = new Set<string>();
  const emittedProps = new Set<string>();

  for (const tag of m) {
    const p = propertyOf(tag);
    if (!p) {
      if (!theirRemovedPlain.has(tag) && !emittedPlain.has(tag)) {
        emittedPlain.add(tag);
        out.push(tag);
      }
      continue;
    }
    if (emittedProps.has(p.name)) continue;
    emittedProps.add(p.name);
    const val = mergedPropValue(p.name);
    if (val !== undefined) out.push(`${p.name}:${val}`);
  }

  for (const tag of t) {
    const p = propertyOf(tag);
    if (!p) {
      if (!basePlain.has(tag) && !emittedPlain.has(tag)) {
        emittedPlain.add(tag);
        out.push(tag);
      }
      continue;
    }
    if (emittedProps.has(p.name)) continue;
    emittedProps.add(p.name);
    const val = mergedPropValue(p.name);
    if (val !== undefined) out.push(`${p.name}:${val}`);
  }

  return out;
}
