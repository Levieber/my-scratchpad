// What stands for a component block in a shared note's body: the server never sends the block's
// own text, which holds the owner's searches and formulas, only a fence the page matches to what
// the server resolved for it (`SharedNote.embeds`, `stats`, `totals` and `progress`, each by `ref`).
//
//   ```pad-shared
//   view 0
//   ```
//
// `view`, `stat`, `total` and `progress` name one resolved component by its `ref`; `row` lists the refs of
// its items; `hidden` is a block a visitor is not shown (a form, one that failed to read).

/** The fence's language: not a registered component, so a reader without it shows a code block. */
export const SHARED_FENCE = "pad-shared";

export type SharedPlaceholder =
  | { kind: "view" | "stat" | "total" | "progress"; ref: number }
  | { kind: "row"; refs: number[] }
  | { kind: "hidden" };

export const placeholderText = (p: SharedPlaceholder) =>
  p.kind === "hidden"
    ? "hidden"
    : p.kind === "row"
      ? `row ${p.refs.join(" ")}`.trim()
      : `${p.kind} ${p.ref}`;

/** What a placeholder fence holds, or null when it is not one this code wrote. */
export function readPlaceholder(text: string): SharedPlaceholder | null {
  const [kind, ...rest] = text.trim().split(/\s+/);
  const refs = rest.map(Number);
  if (kind === "hidden" && refs.length === 0) return { kind };
  if (!refs.every((n) => Number.isInteger(n) && n >= 0)) return null;
  if (kind === "row") return { kind, refs };
  if (
    (kind === "view" || kind === "stat" || kind === "total" || kind === "progress") &&
    refs.length === 1
  )
    return { kind, ref: refs[0]! };
  return null;
}
