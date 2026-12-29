// What `pad api` was asked for, as a request: its path, headers and fields, read as `gh api` reads
// them. Whatever could take the sign-in to another place is refused here.
import * as Effect from "effect/Effect";

import { usage } from "@/cli/root";
import type { ApiError } from "@/client/client";

/**
 * The path to ask `url` for. The sign-in goes with it, so nothing in it may lead out of the server's
 * address: to another site, or, where the scratchpad is under a path, to what is beside it.
 */
export const pathOn = (url: string, typed: string) => {
  if (/^[a-z]:[\\/]/i.test(typed))
    return usage(
      `${typed} is a file's path: some shells on Windows make one of what starts with a slash. Leave the slash out: pad api api/notes`,
    );
  if (/^[a-z][a-z0-9+.-]*:/i.test(typed) || /^[\\/]{2}/.test(typed))
    return usage(
      `pad api takes only a path, such as /api/notes: it asks ${url} alone, the server your sign-in is for.`,
    );
  if (typed.includes("#"))
    return usage(
      "What follows a # in an address is never sent. Write it as %23, or give the search as a field: pad api /api/notes -X GET -f 'q=#market'",
    );
  const path = typed.startsWith("/") ? typed : `/${typed}`;
  if (!URL.canParse(url)) return usage(`${url} isn't a server's address: check PAD_URL.`);
  const { origin, pathname } = new URL(url);
  const root = `${pathname.replace(/\/$/, "")}/`;
  // As it is, and as a proxy in front may read it: with an encoded slash decoded, and two as one.
  const loose = path
    .replace(/\?.*/s, "")
    .replace(/[\t\r\n]/g, "")
    .replace(/%2f|%5c/gi, "/")
    .replace(/[\\/]+/g, "/");
  const staysIn = [path, loose].every((one) => {
    const asked = new URL(url + one);
    return asked.origin === origin && asked.pathname.startsWith(root);
  });
  return staysIn
    ? Effect.succeed(path)
    : usage(`${typed} leads out of ${url}, the server your sign-in is for.`);
};

/** Headers that aren't the request's to set, and why. */
const KEPT: readonly (readonly [RegExp, string])[] = [
  [
    /^(proxy-)?authorization$|^cookie$/,
    "pad sends its own sign-in. Choose another with --agent, or PAD_TOKEN",
  ],
  [
    /^x-pad-(author|client|caller|model|operation)$/,
    "pad says who writes. Use --agent, --model or PAD_AUTHOR",
  ],
  [
    // A proxy picks the site by `Host`: with another, the sign-in would reach that one.
    /^(host|connection|content-length|transfer-encoding|upgrade)$/,
    "it belongs to the connection",
  ],
];

/** The headers given as `Name: value`, by their names in lower case. */
export const headersFrom = Effect.fnUntraced(function* (given: readonly string[]) {
  const headers = new Headers();
  for (const line of given) {
    const colon = line.indexOf(":");
    const name = line.slice(0, Math.max(colon, 0)).trim().toLowerCase();
    // The whole line isn't repeated: it may hold a secret.
    if (!name) return yield* usage("--header takes 'Name: value', such as 'If-Match: \"…\"'.");
    const kept = KEPT.find(([names]) => names.test(name));
    if (kept) return yield* usage(`--header can't set ${name}: ${kept[1]}.`);
    yield* Effect.try({
      try: () => headers.append(name, line.slice(colon + 1).trim()),
      catch: () => usage(`--header ${name} has a character that a header can't carry.`),
    });
  }
  return Object.fromEntries(headers);
});

type Value = string | number | boolean | null;
type Held = Value | Held[] | { [name: string]: Held };
/** A field's name as it was typed, and its value; none for `name[]` alone, an empty list. */
export type Field = readonly [name: string, value: Value | undefined];

const split = (field: string, flag: string) => {
  const at = field.indexOf("=");
  if (at > 0) return Effect.succeed([field.slice(0, at), field.slice(at + 1)] as const);
  if (at < 0 && field.endsWith("[]")) return Effect.succeed([field, undefined] as const);
  return usage(`${flag} takes name=value, and "${field}" isn't that.`);
};

const WORDS = new Map<string, Value>([
  ["true", true],
  ["false", false],
  ["null", null],
]);

/** What `--field` reads in a value: true, false, null and whole numbers are those, the rest is text. */
const typed = (text: string): Value => {
  const word = WORDS.get(text);
  if (word !== undefined) return word;
  const number = /^(0|-?[1-9]\d*)$/.test(text) ? Number(text) : undefined;
  return Number.isSafeInteger(number) ? number! : text;
};

/** The fields in order, those of `--raw-field` first; `read` gives the text of a file, or stdin's for `-`. */
export const fieldsFrom = <R>(
  raw: readonly string[],
  magic: readonly string[],
  read: (path: string) => Effect.Effect<string, ApiError, R>,
): Effect.Effect<Field[], ApiError, R> =>
  Effect.gen(function* () {
    const fields: Field[] = [];
    for (const field of raw) fields.push(yield* split(field, "--raw-field"));
    for (const field of magic) {
      const [name, text] = yield* split(field, "--field");
      const value = text?.startsWith("@") ? yield* read(text.slice(1)) : text && typed(text);
      fields.push([name, value]);
    }
    return fields;
  });

const NAME = /^([^[\]]+)((?:\[[^[\]]+\])*)(\[\])?$/;
// Without a prototype, so that a field named `__proto__` is only a field.
const empty = (): Record<string, Held> => Object.create(null);
const isObject = (held: Held | undefined): held is Record<string, Held> =>
  typeof held === "object" && held !== null && !Array.isArray(held);

/**
 * The fields as one JSON object: `a[b]=1` is inside `a`, and each `a[]=1` is one more of a list. A
 * second value for one name is refused, where the first would be lost.
 */
export const bodyOf = Effect.fnUntraced(function* (fields: readonly Field[]) {
  const body = empty();
  for (const [name, value] of fields) {
    const [, first, inner = "", list] = NAME.exec(name) ?? [];
    if (first === undefined)
      return yield* usage(
        `"${name}" isn't a field's name: use name, name[inner] or name[]. Send anything else with --input.`,
      );
    const path = [first, ...[...inner.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]!)];
    const last = path.pop()!;
    let into: Held | undefined = body;
    for (const step of path) into = isObject(into) ? (into[step] ??= empty()) : undefined;
    const twice = usage(
      `The field ${name} is given twice, or as two different things.${list ? "" : ` For a list, write ${name}[]=… for each.`}`,
    );
    if (!isObject(into)) return yield* twice;
    if (!list) {
      if (last in into) return yield* twice;
      into[last] = value!;
      continue;
    }
    const held = (into[last] ??= []);
    if (!Array.isArray(held)) return yield* twice;
    if (value !== undefined) held.push(value);
  }
  return JSON.stringify(body);
});

/** The path with the fields in its query, where a list is the same name again. */
export const withQuery = (path: string, fields: readonly Field[]) => {
  const query = new URLSearchParams(
    fields.flatMap(([name, value]) =>
      value === undefined ? [] : [[name.replace(/\[\]$/, ""), String(value)]],
    ),
  ).toString();
  return query ? `${path}${path.includes("?") ? "&" : "?"}${query}` : path;
};
