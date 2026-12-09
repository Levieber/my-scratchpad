import type { NoteDiff } from "@/web/lib/api";
import { cn } from "@/web/lib/utils";

type Kind = "hunk" | "add" | "del" | "ctx";

// The unified diff's own header names the revisions, which the panel already shows. Each line is
// numbered as it reads where it is: a removed one in the old text, the rest in the new.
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
        return { kind: "hunk" as Kind, line, n: null };
      }
      const kind: Kind = line[0] === "+" ? "add" : line[0] === "-" ? "del" : "ctx";
      const n = kind === "del" ? old++ : kind === "add" ? next++ : (old++, next++);
      return { kind, line: line.slice(1), n };
    });
};

// GitHub's way: a 3 px bar says added or removed, the row only a whisper of its colour, so the
// text keeps its contrast in both themes. Unchanged rows keep the bar's width, so all align.
const ROW: Record<Kind, string> = {
  hunk: "mt-1.5 border-transparent text-muted-foreground",
  add: "border-success bg-diff-add",
  del: "border-destructive bg-diff-del",
  ctx: "border-transparent",
};
const SIGN: Record<Kind, string> = { hunk: "", add: "+", del: "−", ctx: "" };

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
          {diffRows(diff.diff).map((row, i) =>
            row.kind === "hunk" ? (
              <div key={i} className={cn("border-l-3 px-3 wrap-anywhere", ROW.hunk)}>
                {row.line}
              </div>
            ) : (
              <div
                key={i}
                data-diff={row.kind}
                className={cn("grid grid-cols-[4ch_2ch_minmax(0,1fr)] border-l-3", ROW[row.kind])}
              >
                <span
                  data-diff-line
                  aria-hidden="true"
                  className="pr-2 text-right text-muted-foreground select-none"
                >
                  {row.n}
                </span>
                <span data-diff-sign className="text-center text-muted-foreground select-none">
                  {SIGN[row.kind]}
                </span>
                <span className="pr-3 whitespace-pre-wrap wrap-anywhere">{row.line}</span>
              </div>
            ),
          )}
        </figure>
      ) : (
        <p className={meta}>The text didn't change.</p>
      )}
    </>
  );
}
