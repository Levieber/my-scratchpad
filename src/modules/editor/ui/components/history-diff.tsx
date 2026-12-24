import type { NoteDiff } from "@/app/ui/helpers/api";
import { dictionary, t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

type Kind = "hunk" | "add" | "del" | "ctx";

// The unified diff's own header names the revisions, which the panel already shows. Each line keeps
// its old and new line numbers so the gutter aligns like GitHub's.
const diffRows = (diff: string) => {
  let old = 0;
  let next = 0;
  return diff
    .split("\n")
    .filter((line, i) => line && !(i < 2 && /^(---|\+\+\+) /.test(line)))
    .map((line) => {
      const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      if (hunk) {
        old = Number(hunk[1]);
        next = Number(hunk[2]);
        return { kind: "hunk" as Kind, line, old: null, next: null };
      }
      if (line.startsWith("\\")) return { kind: "hunk" as Kind, line, old: null, next: null };
      const kind: Kind = line[0] === "+" ? "add" : line[0] === "-" ? "del" : "ctx";
      const o = kind === "add" ? null : old++;
      const n = kind === "del" ? null : next++;
      return { kind, line: line.slice(1), old: o, next: n };
    });
};

// GitHub's way: a 3 px bar says added or removed, the row only a whisper of its colour, so the
// text keeps its contrast in both themes. Unchanged rows keep the bar's width, so all align.
const ROW: Record<Kind, string> = {
  hunk: "border-b border-border bg-muted px-3 py-1 text-xs text-muted-foreground",
  add: "border-success bg-diff-add",
  del: "border-destructive bg-diff-del",
  ctx: "border-transparent",
};
const SIGN: Record<Kind, string> = { hunk: "", add: "+", del: "−", ctx: "" };
const SIGN_TONE: Record<Kind, string> = {
  hunk: "",
  add: "font-semibold text-success",
  del: "font-semibold text-destructive",
  ctx: "text-muted-foreground",
};

const meta = "text-xs text-muted-foreground";

export type FromTo = { from: unknown; to: unknown };

// A changed title, kind or tag list as text.
const show = (v: unknown): string => {
  if (Array.isArray(v)) return v.map((x) => `#${String(x)}`).join(" ") || t.history.noTags;
  return typeof v === "string" ? v : dictionary.activity.none;
};

/** What became of things that have a value before and after: a title, the tags, a view's layout. */
export function FieldChanges({ changes }: { changes: Record<string, FromTo> }) {
  const fields = Object.entries(changes);
  if (fields.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground">
      {fields.map(([field, c]) => (
        <p key={field} className="wrap-anywhere">
          {field}: <del className="text-destructive">{show(c.from)}</del> →{" "}
          <ins className="font-semibold text-success no-underline">{show(c.to)}</ins>
        </p>
      ))}
    </div>
  );
}

/** A note diff's fields, which the API names in English, by what a person calls them. */
const named = ({ title, tags }: NoteDiff["changes"]) => ({
  ...(title && { [t.common.title.toLowerCase()]: title }),
  ...(tags && { [t.common.tags.toLowerCase()]: tags }),
});

/**
 * What a revision changed, as History's Diff: its title, kind or tags, then its text's diff, whose
 * `label` tells it from others on the page.
 */
export function HistoryDiff({
  diff,
  label = t.history.textChanges,
}: {
  diff: NoteDiff;
  label?: string;
}) {
  return (
    <>
      <FieldChanges changes={named(diff.changes)} />
      {diff.diff ? (
        <figure
          className="m-0 overflow-auto rounded-md border border-border bg-background font-mono text-caption"
          aria-label={label}
        >
          {diffRows(diff.diff).map((row, i) =>
            row.kind === "hunk" ? (
              <div key={i} className={cn("wrap-anywhere", i > 0 && "border-t", ROW.hunk)}>
                {row.line}
              </div>
            ) : (
              <div
                key={i}
                data-diff={row.kind}
                className={cn(
                  "grid grid-cols-[4ch_2ch_minmax(0,1fr)] border-l-3 py-0.5 wide:grid-cols-[4ch_4ch_2ch_minmax(0,1fr)]",
                  ROW[row.kind],
                )}
              >
                <span
                  data-diff-line={row.kind === "del" ? "" : undefined}
                  aria-hidden="true"
                  className={cn(
                    "pr-2 text-right text-xs text-muted-foreground tabular-nums select-none",
                    row.kind !== "del" && "max-wide:hidden",
                  )}
                >
                  {row.old ?? ""}
                </span>
                <span
                  data-diff-line={row.kind !== "del" ? "" : undefined}
                  aria-hidden="true"
                  className={cn(
                    "pr-2 text-right text-xs text-muted-foreground tabular-nums select-none",
                    row.kind === "del" && "max-wide:hidden",
                  )}
                >
                  {row.next ?? ""}
                </span>
                <span data-diff-sign className={cn("text-center select-none", SIGN_TONE[row.kind])}>
                  {SIGN[row.kind]}
                </span>
                <span className="pr-3 pl-1.5 whitespace-pre-wrap wrap-anywhere">{row.line}</span>
              </div>
            ),
          )}
        </figure>
      ) : (
        <p className={meta}>{t.history.unchanged}</p>
      )}
    </>
  );
}
