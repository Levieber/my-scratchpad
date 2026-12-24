// A note's tags as the editor shows them: plain tags in the tag field, properties as rows. Both
// live in one comma-separated text (the draft), so these keep every other tag as it was typed.
import { propertyOf } from "@/modules/properties/domain/properties";

type Part = { raw: string; property: { name: string; value: string } | null };

const partsOf = (text: string): Part[] =>
  text.split(",").map((raw) => ({ raw, property: propertyOf(raw.trim()) }));

/** The plain tags, as the tag field shows them. */
export const plainTagsText = (text: string): string =>
  partsOf(text)
    .filter((p) => !p.property)
    .map((p) => p.raw)
    .join(",")
    .replace(/^\s+/, "");

/** The properties, the first of each name, in the order written. */
export const propertyRows = (text: string): { name: string; value: string }[] => {
  const seen = new Set<string>();
  return partsOf(text).flatMap(({ property }) => {
    if (!property || seen.has(property.name)) return [];
    seen.add(property.name);
    return [property];
  });
};

/**
 * The tags with the tag field's text in place of the plain tags; the properties stay as they are,
 * except a property typed into the field, which replaces the note's one of its name.
 */
export const editPlainTags = (text: string, plain: string): string => {
  const typedNames = new Set(partsOf(plain).flatMap((p) => (p.property ? [p.property.name] : [])));
  const kept = partsOf(text)
    .filter((p) => p.property && !typedNames.has(p.property.name))
    .map((p) => p.raw);
  return [plain.trim() ? plain : null, ...kept].filter(Boolean).join(",");
};

const leadingSpace = (raw: string) => /^\s*/.exec(raw)![0];

/**
 * The tags with property `name` set to `value`: its first tag replaced where it stood, the others
 * of its name dropped, or added at the end; `null` removes it.
 */
export const setPropertyTag = (text: string, name: string, value: string | null): string => {
  const tag = value === null ? null : `${name}:${value}`;
  const parts = partsOf(text).filter((p) => p.property || p.raw.trim() !== "");
  const first = parts.findIndex((p) => p.property?.name === name);
  const out = parts.flatMap((p, i) => {
    if (p.property?.name !== name) return [p.raw];
    return i === first && tag !== null ? [`${leadingSpace(p.raw)}${tag}`] : [];
  });
  if (tag !== null && first === -1) out.push(out.length ? ` ${tag}` : tag);
  return out.join(",");
};
