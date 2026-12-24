import { isObject } from "@/modules/views/domain/layouts";

import { among, clip } from "./closest";
import type { Problem } from "./problems";

/** What someone sent under a name that isn't one of `known`: ignored, and told so. */
export const unknownNames = (
  given: Iterable<string>,
  known: readonly string[],
  what: "parameter" | "field" | "argument",
  /** Where it was sent, when inside another field: `edits[0].`. */
  path = "",
): Problem[] =>
  [...new Set(given)]
    .filter((name) => !known.includes(name))
    .map((name) => {
      const { hint, ...names } = among(name, known);
      const message = `There is no ${what} "${path}${clip(name)}" here, so it is ignored.`;
      return {
        code: "requestUnknown",
        field: path + clip(name),
        message: known.length ? `${message} ${hint}` : message,
        ...names,
      };
    });

/** What is read here of a JSON Schema. */
export type JsonSchema = {
  $ref?: string;
  properties?: Record<string, JsonSchema>;
  additionalProperties?: unknown;
  items?: JsonSchema;
} & Partial<Record<"allOf" | "oneOf" | "anyOf", JsonSchema[]>>;

/** More would only repeat a mistake made in every entry of a long list. */
const MOST = 20;

/**
 * The fields inside those of `sent` that its schema doesn't have, at any depth. The ones of `sent`
 * itself are left to who calls, who knows what they are. An object said to take any field takes
 * these too, unless `closed`: a tool says so of all of its own, and drops them.
 */
export function unknownInside(
  sent: Record<string, unknown>,
  schema: JsonSchema,
  what: "field" | "argument",
  { named = {}, closed = false }: { named?: Record<string, JsonSchema>; closed?: boolean } = {},
): Problem[] {
  const parts = (one: JsonSchema): JsonSchema[] => {
    const own = one.$ref ? named[one.$ref.split("/").at(-1)!] : undefined;
    const joined = [...(one.allOf ?? []), ...(one.oneOf ?? []), ...(one.anyOf ?? [])];
    return [one, ...(own ? parts(own) : []), ...joined.flatMap(parts)];
  };
  const found: Problem[] = [];
  const read = (value: unknown, given: readonly JsonSchema[], path: string) => {
    if (found.length >= MOST) return;
    const all = given.flatMap(parts);
    if (Array.isArray(value)) {
      const items = all.flatMap((one) => one.items ?? []);
      if (items.length) value.forEach((entry, i) => read(entry, items, `${path}[${i}]`));
    } else if (isObject(value)) {
      const known = [...new Set(all.flatMap((one) => Object.keys(one.properties ?? {})))];
      const others = all.flatMap((one) =>
        isObject(one.additionalProperties) ? [one.additionalProperties as JsonSchema] : [],
      );
      const open = !closed && all.some((one) => one.additionalProperties);
      if (path && known.length && !open)
        found.push(...unknownNames(Object.keys(value), known, what, `${path}.`));
      for (const [key, entry] of Object.entries(value)) {
        const own = all.flatMap((one) =>
          one.properties && Object.hasOwn(one.properties, key) ? [one.properties[key]!] : [],
        );
        read(entry, own.length ? own : others, path ? `${path}.${key}` : key);
      }
    }
  };
  read(sent, [schema], "");
  return found.slice(0, MOST);
}
