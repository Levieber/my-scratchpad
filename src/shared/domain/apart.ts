// Names that can't be given together: the arguments of an agent's tool, the flags of a command.
// What is told of them and what is refused are read from one declaration, so they can't disagree.

/**
 * Every name that may be left out, with those before it that it can't go with: a pair is said
 * once, and `[]` says that somebody looked.
 */
export type Apart = Readonly<Record<string, readonly string[]>>;

/** Two of `apart` that were both given and can't be, the one that says so first. */
export const clashIn = (
  apart: Apart,
  isGiven: (name: string) => boolean,
): readonly [string, string] | undefined => {
  for (const [name, others] of Object.entries(apart)) {
    const other = others.find(isGiven);
    if (other !== undefined && isGiven(name)) return [name, other];
  }
  return undefined;
};

const either = (names: readonly string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

/** What `apart` keeps apart as a sentence, each name written by `written`: "" for nothing. */
export const apartSaid = (apart: Apart, written: (name: string) => string) => {
  const said = Object.entries(apart).flatMap(([name, others]) =>
    others.length ? [`${written(name)} can't go with ${either(others.map(written))}`] : [],
  );
  return said.length ? `${said.join("; ")}.` : "";
};

/** Names of which one has to be given; `Apart` says that no two can be. */
export type Needed = readonly string[];

/** Whether none of `needed` was given. */
export const noneOf = (needed: Needed, isGiven: (name: string) => boolean) =>
  needed.length > 0 && !needed.some(isGiven);

/** What `needed` asks for as a sentence: "" for nothing. */
export const neededSaid = (needed: Needed, written: (name: string) => string) =>
  needed.length ? `Give ${either(needed.map(written))}.` : "";
