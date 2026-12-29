// Recurring notes: a live `kind:template` note carrying `every:<cycle>` and `next:<date>` is a
// rule. When `next` has come, a note is made from the template and `next` moves to the following
// date, in one transaction so a restart can't make the same entry twice. No table of its own: the
// rule is the template's tags, so history, export, trash and restore already cover it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { byServer } from "@/modules/access/storage/origin";
import {
  type Cycle,
  nextOccurrence,
  printCycle,
  SCHEDULE_PROPERTIES,
} from "@/modules/notes/domain/recurrence";
import { intoProblem, readSchedule, type Schedule } from "@/modules/notes/domain/schedule";
import { renderTemplate, templateOutgrows } from "@/modules/notes/domain/templates";
import { propertyOf, rawValue } from "@/modules/properties/domain/properties";
import type { Note, RecurringRule } from "@/shared/domain/domain";
import { dayIn } from "@/shared/domain/time-zone";
import { NoteTooLarge, RecurringNotFound, RecurringTargetMissing } from "@/shared/storage/errors";
import { run } from "@/shared/storage/sql";

import type { makeNotes } from "./notes";
import type { makeTemplates } from "./templates";

/** The most notes one rule makes in one run: a typo like `next:1990-01-01` can't flood the database. */
export const MAX_CATCH_UP = 31;

/** The schedule's own author, on the notes it makes and the template's advances. */
export const SCHEDULE_AUTHOR = "schedule";

type Parsed = { note: Note; cycle: Cycle; next: string; until: string | null; tz: string | null };

/** The rule a note's tags make, or null when it isn't one that runs. */
const parse = (note: Note): Parsed | null => {
  const read = readSchedule(note.tags);
  if (!read?.cycle || !read.next) return null;
  return { note, cycle: read.cycle, next: read.next, until: read.until, tz: read.tz };
};

const todayFor = (rule: Parsed, defaultZone: string) =>
  Effect.map(Clock.currentTimeMillis, (now) => dayIn(rule.tz ?? defaultZone, now));

/**
 * The rule's tags once `next` has moved one cycle on (and gone, past `until`). A month that
 * clamped (Jan 31 → Feb 28) would otherwise forget the day it started on, so the first clamp
 * writes it as `anchor:<day>` and every later step counts from it (→ Mar 31).
 */
const advance = (rule: Parsed): string[] => {
  const stored = Number(rawValue(rule.note.tags, "anchor"));
  const anchor = stored >= 1 && stored <= 31 ? stored : Number(rule.next.slice(8, 10));
  const to = nextOccurrence(rule.next, rule.cycle, anchor);
  const live = to !== null && (rule.until === null || to <= rule.until) ? to : null;
  const clamped = live !== null && Number(live.slice(8, 10)) < anchor;
  const unit = rule.cycle.unit === "m" || rule.cycle.unit === "y";
  const keep = (t: string) => {
    const name = propertyOf(t)?.name;
    return name !== "next" && !(clamped && unit && name === "anchor");
  };
  return [
    ...rule.note.tags.filter(keep),
    ...(live ? [`next:${live}`] : []),
    ...(clamped && unit ? [`anchor:${anchor}`] : []),
  ];
};

export const makeRecurring = (
  sql: SqlClient.SqlClient,
  notes: Pick<ReturnType<typeof makeNotes>, "get" | "create" | "update" | "pagesNamed">,
  { templates }: Pick<ReturnType<typeof makeTemplates>, "templates">,
) => {
  const templateNotes = Effect.flatMap(templates, (found) =>
    Effect.forEach(found, (t) => notes.get(t.id)),
  );
  const parsed = Effect.map(templateNotes, (all) => all.flatMap((n) => parse(n) ?? []));

  // `into:` names a live page as `pad-form`'s `into` does: by id, else by the one title so.
  const resolveInto = (name: string) =>
    Effect.map(notes.pagesNamed(name), ({ byId, byTitle }) => ({
      page: byId ?? (byTitle.length === 1 ? byTitle[0]! : null),
      found: byTitle.length,
    }));

  /** Where a template's notes go, and what is wrong with its `into:`. */
  const placeOf = (template: Note) =>
    Effect.gen(function* () {
      const into = rawValue(template.tags, "into");
      const name = into ?? template.parent_id;
      if (name === null) return { target: null, problems: [] };
      const { page, found } = yield* resolveInto(name);
      return {
        target: page,
        problems: into !== null && !page ? [intoProblem(into, found)] : [],
      };
    });

  const targetOf = (rule: Parsed) => Effect.map(placeOf(rule.note), ({ target }) => target);

  const describe = (note: Note, schedule: Schedule) =>
    Effect.map(placeOf(note), ({ target, problems }): RecurringRule => ({
      id: note.id,
      title: note.title,
      cycle: schedule.cycle && printCycle(schedule.cycle),
      next: schedule.next,
      until: schedule.until,
      tz: schedule.tz,
      target: target && { id: target.id, title: target.title },
      runs: schedule.cycle !== null && schedule.next !== null && problems.length === 0,
      problems: [...schedule.problems, ...problems],
    }));

  const recurring = Effect.flatMap(templateNotes, (all) =>
    Effect.forEach(
      all.flatMap((note) => {
        const schedule = readSchedule(note.tags);
        return schedule ? [{ note, schedule }] : [];
      }),
      ({ note, schedule }) => describe(note, schedule),
    ),
  );

  /**
   * The note `rule`'s `next` is for, under `target`, and `next` moved on: the note is the
   * schedule's, the template's revision `templateAuthor`'s. The caller holds the transaction.
   */
  const make = (rule: Parsed, target: { id: string } | null, templateAuthor: string) =>
    Effect.gen(function* () {
      if (templateOutgrows(rule.note)) return yield* new NoteTooLarge();
      const rendered = renderTemplate(rule.note, `${rule.next}T00:00`);
      const stampsDate =
        rawValue(rule.note.tags, "date") !== null ||
        /\{\{\s*date\s*\}\}/.test(rule.note.title + rule.note.body);
      const tags = [
        ...rendered.tags.filter((t) => {
          const name = propertyOf(t)?.name;
          return (
            !(SCHEDULE_PROPERTIES as readonly (string | undefined)[]).includes(name) &&
            !(stampsDate && name === "date")
          );
        }),
        ...(stampsDate ? [`date:${rule.next}`] : []),
      ];
      const made = yield* byServer(
        notes.create(
          { title: rendered.title, body: rendered.body, tags, parent_id: target?.id ?? null },
          SCHEDULE_AUTHOR,
        ),
      );
      yield* notes.update(rule.note.id, { tags: advance(rule) }, templateAuthor, undefined, {
        fold: false,
      });
      return made;
    });

  /**
   * One step of a rule, in one transaction and read again inside it, so two runs at once make one
   * note. Makes the note when `next` has come (and `until` hasn't passed); undefined otherwise.
   */
  const step = (id: string, defaultZone: string) =>
    run(
      Effect.gen(function* () {
        const found = yield* Effect.option(notes.get(id));
        const rule = found._tag === "Some" ? parse(found.value) : null;
        if (!rule) return undefined;
        if (rule.next > (yield* todayFor(rule, defaultZone))) return undefined;
        if (rule.until !== null && rule.next > rule.until) return undefined;
        const target = yield* targetOf(rule);
        // A named page that isn't there is left alone, not guessed at: nothing is written elsewhere.
        if (!target && rawValue(rule.note.tags, "into") !== null) {
          yield* Effect.logWarning("recurring note skipped: into: names no live page").pipe(
            Effect.annotateLogs({ note: id, into: rawValue(rule.note.tags, "into") }),
          );
          return undefined;
        }
        return yield* byServer(make(rule, target, SCHEDULE_AUTHOR)).pipe(
          Effect.catchTag("NoteTooLarge", () =>
            Effect.logWarning("recurring note skipped: it would grow past the size limit").pipe(
              Effect.annotateLogs({ note: id }),
              Effect.as(undefined),
            ),
          ),
        );
      }).pipe(sql.withTransaction),
    );

  return {
    /** Every live recurring template, soonest first; those with no readable `next:` before them. */
    recurring: Effect.map(recurring, (all) =>
      all.toSorted(
        (a, b) => (a.next ?? "").localeCompare(b.next ?? "") || a.id.localeCompare(b.id),
      ),
    ).pipe(run),

    /** What is wrong with a note's schedule; nothing for a note without one. */
    scheduleProblems: (note: Note) => {
      const schedule = readSchedule(note.tags);
      return schedule
        ? run(Effect.map(describe(note, schedule), ({ problems }) => problems))
        : Effect.succeed([]);
    },

    /** Makes what is due now, up to MAX_CATCH_UP per rule; answers the notes made. */
    runRecurring: (defaultZone: string) =>
      Effect.gen(function* () {
        const made: Note[] = [];
        for (const rule of yield* parsed) {
          for (let i = 0; i < MAX_CATCH_UP; i += 1) {
            const note = yield* step(rule.note.id, defaultZone);
            if (!note) break;
            made.push(note);
          }
        }
        return made;
      }).pipe(run),

    /**
     * Makes the note `next` is for now, whatever the day, and moves `next` on: "Create now". The
     * note is the schedule's; the template's revision is `author`'s. Refused when `into:` names no
     * live page, since the note has nowhere to go.
     */
    runRecurringNow: (id: string, author: string) =>
      run(
        Effect.gen(function* () {
          const found = yield* Effect.option(notes.get(id));
          const rule = found._tag === "Some" ? parse(found.value) : null;
          if (!rule) return yield* new RecurringNotFound({ id });
          const target = yield* targetOf(rule);
          const into = rawValue(rule.note.tags, "into");
          if (!target && into !== null) return yield* new RecurringTargetMissing({ id, into });
          return yield* make(rule, target, author);
        }).pipe(sql.withTransaction),
      ),

    /** Moves `next` one cycle on without making a note, as `author`. */
    skipRecurring: (id: string, author: string) =>
      run(
        Effect.gen(function* () {
          const found = yield* Effect.option(notes.get(id));
          const rule = found._tag === "Some" ? parse(found.value) : null;
          if (!rule) return yield* new RecurringNotFound({ id });
          return yield* notes.update(id, { tags: advance(rule) }, author, undefined, {
            fold: false,
          });
        }).pipe(sql.withTransaction),
      ),
  };
};
