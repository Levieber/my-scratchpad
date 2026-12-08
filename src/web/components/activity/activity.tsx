import { Button } from "@ui-sdk/react/button";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { ACTIVITY_VERBS, type ActivityEntry } from "@/shared/activity";
import { Hint } from "@/web/components/shell/hint";
import { QuietLinkButton } from "@/web/components/shell/quiet";
import { buttonVariants } from "@/web/components/ui/button";
import { useActivity, type Who } from "@/web/hooks/activity.hook";
import { openNote } from "@/web/hooks/editor.hook";
import { useViews } from "@/web/hooks/notes.hook";
import { useParentTitles } from "@/web/hooks/pages.hook";
import { go } from "@/web/hooks/route.hook";
import { ago } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

const WHO: Record<Who, string> = { everyone: "Everyone", human: "Me", agent: "Agents" };
const PAGE = 50;

/**
 * Prototype (#90): every write to the scratchpad, newest first, from `GET /api/activity`, built
 * from ui-sdk's components as they ship (styled by their slots in index.css).
 */
export function Activity() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const before = document.title;
    document.title = `Activity · ${before}`;
    headingRef.current?.focus();
    return () => {
      document.title = before;
    };
  }, []);
  const [who, setWho] = useState<Who>("everyone");
  const [toReview, setToReview] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const entries = useActivity(who, toReview, limit);
  const switchId = useId();

  return (
    <main className="flex scroll-column flex-col gap-4 py-3.5 [--column:820px] [--gutter:1.25rem] max-wide:py-3 max-wide:[--gutter:1rem]">
      <header className="flex items-center gap-2">
        <Hint label="Back to notes">
          <button
            type="button"
            className={buttonVariants({ variant: "ghost", size: "icon" })}
            aria-label="Back to notes"
            onClick={() => go("notes")}
          >
            <ArrowLeftIcon />
          </button>
        </Hint>
        <h1 ref={headingRef} tabIndex={-1} className="flex-1 text-title font-bold outline-none">
          Activity
        </h1>
      </header>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <SegmentedControl aria-label="Who" value={who} onValueChange={(v) => v && setWho(v)}>
          <SegmentedControlIndicator />
          {(Object.keys(WHO) as Who[]).map((w) => (
            <SegmentedControlItem key={w} value={w}>
              {WHO[w]}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <span className="flex items-center gap-2 text-sm">
          <Switch id={switchId} checked={toReview} onCheckedChange={setToReview}>
            <SwitchThumb />
          </Switch>
          <label htmlFor={switchId}>Only what isn't reviewed</label>
        </span>
      </div>

      {entries === undefined ? null : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing written yet.</p>
      ) : (
        <Days entries={entries} />
      )}
      {entries?.length === limit && (
        <Button
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
          onClick={() => setLimit(limit + PAGE)}
        >
          Show older
        </Button>
      )}
    </main>
  );
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

/** The entries under a heading per day, so a burst of an agent's writes reads as one stretch. */
function Days({ entries }: { entries: readonly ActivityEntry[] }) {
  const notes = [
    ...new Set(entries.filter((e) => e.action.startsWith("note.")).map((e) => e.target)),
  ];
  const titles = useParentTitles(notes);
  const views = new Map(useViews().map((v) => [v.id, v.name]));
  const days = Map.groupBy(entries, (e) => day(e.created_at));
  return [...days].map(([label, list]) => (
    <section key={label} aria-label={label} className="flex flex-col gap-1">
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {label}
      </h2>
      <ul className="flex flex-col">
        {list.map((e) => (
          <Entry
            key={e.id}
            entry={e}
            title={e.action.startsWith("note.") ? titles.get(e.target) : views.get(e.target)}
          />
        ))}
      </ul>
    </section>
  ));
}

function Entry({ entry: e, title }: { entry: ActivityEntry; title: string | undefined }) {
  const note = e.action.startsWith("note.") && e.action !== "note.purge";
  const name = title ?? (e.action.startsWith("note.") ? "a note no longer here" : "a view");
  return (
    <li className="flex items-baseline gap-2 border-b border-border py-2 text-sm last:border-0">
      <span className="flex-1">
        <span className="font-medium">{e.author === "human" ? "You" : e.author}</span>{" "}
        {ACTIVITY_VERBS[e.action]}{" "}
        {note && title ? (
          <QuietLinkButton
            className="text-foreground"
            onClick={() => {
              go("notes");
              void openNote(e.target);
            }}
          >
            {name}
          </QuietLinkButton>
        ) : (
          <span className="text-muted-foreground">{name}</span>
        )}
        {e.detail?.revision_id !== undefined && (
          <span className="text-muted-foreground"> · rev {e.detail.revision_id}</span>
        )}
      </span>
      {e.reviewed_at && <span className="text-xs text-muted-foreground">reviewed</span>}
      <time dateTime={e.created_at} className="text-xs text-muted-foreground">
        {ago(e.created_at)}
      </time>
    </li>
  );
}
