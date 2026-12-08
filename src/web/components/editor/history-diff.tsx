import type { NoteDiff } from "@/web/lib/api";
import { cn } from "@/web/lib/utils";

// The unified diff's own header names the revisions, which the panel already shows.
const diffRows = (diff: string) =>
  diff
    .split("\n")
    .filter((line, i) => line && !(i < 2 && /^(---|\+\+\+) /.test(line)))
    .map((line) => ({
      line,
      kind: line.startsWith("@@")
        ? ("hunk" as const)
        : line[0] === "+"
          ? ("add" as const)
          : line[0] === "-"
            ? ("del" as const)
            : ("ctx" as const),
    }));

const ROW = {
  hunk: "mt-1.5 text-muted-foreground",
  add: "bg-success/14",
  del: "bg-destructive/14",
  ctx: "",
};

const meta = "text-xs text-muted-foreground";

// A changed title, kind or tag list as text.
const show = (v: unknown): string => {
  if (Array.isArray(v)) return v.map((t) => `#${String(t)}`).join(" ") || "none";
  return typeof v === "string" ? v : "none";
};

/** What a revision changed, as History's Diff: its title, kind or tags, then its text's diff. */
export function HistoryDiff({ diff }: { diff: NoteDiff }) {
  return (
    <>
      {Object.entries(diff.changes).map(([field, c]) => (
        <p key={field} className={meta}>
          {field}: <del>{show(c.from)}</del> →{" "}
          <ins className="text-success no-underline">{show(c.to)}</ins>
        </p>
      ))}
      {diff.diff ? (
        <figure
          className="m-0 flex-1 overflow-auto rounded-lg border border-border bg-card py-2 font-mono text-caption"
          aria-label="Changes to the text"
        >
          {diffRows(diff.diff).map((row, i) => (
            <div key={i} className={cn("px-3 whitespace-pre-wrap wrap-anywhere", ROW[row.kind])}>
              {row.line}
            </div>
          ))}
        </figure>
      ) : (
        <p className={meta}>The text didn't change.</p>
      )}
    </>
  );
}
