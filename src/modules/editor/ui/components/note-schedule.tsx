// A recurring template's schedule, as one quiet line in the note's sheet under the tags row: when
// its next note is made and where, with the two things a person does by hand. The schedule itself
// is ordinary properties (every:, next:, until:, tz:, into:), edited in the Properties drawer.
import { RepeatIcon } from "lucide-react";

import { AuthoringReasons } from "@/modules/blocks/ui/components/component-error";
import { type Cycle, endedSchedule, parseCycle } from "@/modules/notes/domain/recurrence";
import { useScheduleActions, useScheduleOf } from "@/modules/notes/ui/hooks/recurring.hook";
import { useUnsyncedIds } from "@/modules/offline/ui/hooks/pending.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { locale, t } from "@/shared/ui/helpers/lang";

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** A cycle in words, in the app's language: `monthly`, `every 3 months`. */
const cycleText = ({ every, unit }: Cycle) =>
  every === 1
    ? {
        d: t.recurring.daily,
        w: t.recurring.weekly,
        m: t.recurring.monthly,
        y: t.recurring.yearly,
      }[unit]
    : {
        d: t.recurring.everyDays,
        w: t.recurring.everyWeeks,
        m: t.recurring.everyMonths,
        y: t.recurring.everyYears,
      }[unit](every);

/** The schedule line of the note `id`; nothing for a note that isn't a recurring template. */
export function NoteSchedule({ id, tags }: { id: string; tags: readonly string[] }) {
  const rule = useScheduleOf(id);
  // A note the server hasn't seen yet has no schedule to act on.
  const unsynced = useUnsyncedIds().has(id);
  const { createNow, skipNext, pending, creating, skipping } = useScheduleActions(id);
  if (!rule) {
    const ended = endedSchedule(tags);
    return ended ? (
      <section
        data-slot="pad-note-schedule"
        aria-label={t.recurring.label}
        className="flex items-center gap-x-3 border-b border-border bg-muted/40 px-5 py-2 text-sm text-muted-foreground max-wide:px-3"
      >
        <RepeatIcon aria-hidden="true" className="size-3.5 flex-none" />
        <span className="min-w-0 wrap-anywhere">
          {t.recurring.ended(cycleText(ended.cycle), day(ended.until))}
        </span>
      </section>
    ) : null;
  }
  const cycle = parseCycle(rule.cycle ?? "");
  return (
    <section
      data-slot="pad-note-schedule"
      aria-label={t.recurring.label}
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-muted/40 px-5 py-2 text-sm max-wide:px-3"
    >
      <RepeatIcon aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
      <span className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
        {cycle && rule.next
          ? t.recurring.line(cycleText(cycle), day(rule.next), rule.target?.title ?? null)
          : t.recurring.stopped}
      </span>
      <span className="flex gap-2 max-wide:w-full">
        <Button
          size="sm"
          className="max-wide:flex-1"
          disabled={(pending && !creating) || unsynced || !rule.runs}
          pending={creating}
          onClick={createNow}
        >
          {t.recurring.createNow}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="max-wide:flex-1"
          disabled={(pending && !skipping) || unsynced || !cycle || !rule.next}
          pending={skipping}
          onClick={skipNext}
        >
          {t.recurring.skipNext}
        </Button>
      </span>
      {rule.problems.length > 0 && (
        // The schedule's own words, written by hand, are told as blocks are.
        <AlertCard
          slot="pad-schedule-problems"
          tone={rule.runs ? "warning" : "error"}
          className="w-full"
        >
          <AuthoringReasons reasons={rule.problems.map(({ message }) => message)} />
        </AlertCard>
      )}
    </section>
  );
}
