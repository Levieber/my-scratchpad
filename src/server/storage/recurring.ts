// Recurring notes: a live `kind:template` note carrying `every:<cycle>` and `next:<date>` is a
// rule. When `next` has come, a note is made from the template and `next` moves to the following
// date, in one transaction so a restart can't make the same entry twice. No table of its own: the
// rule is the template's tags, so history, export, trash and restore already cover it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import type { Note, RecurringRule } from "@/shared/domain";
import { dayIn, isTimeZone, propertyOf, rawValue } from "@/shared/properties";
import { type Cycle, nextOccurrence, parseCycle, printCycle } from "@/shared/recurrence";
import { renderTemplate } from "@/shared/templates";

import { RecurringNotFound, RecurringTargetMissing } from "./errors";
import type { makeNotes } from "./notes";
import { ALIVE } from "./rows";
import { run } from "./sql";
import type { makeTemplates } from "./templates";

/** The most notes one rule makes in one run: a typo like `next:1990-01-01` can't flood the database. */
export const MAX_CATCH_UP = 31;

/** The schedule's own author, on the notes it makes and the template's advances. */
export const SCHEDULE_AUTHOR = "schedule";

/** The properties of a rule: none of them is copied onto the notes it makes. */
const RULE_PROPERTIES = ["every", "next", "until", "tz", "into", "anchor"] as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (text: string | null) => (text !== null && DATE.test(text) ? text : null);

type Parsed = { note: Note; cycle: Cycle; next: string; until: string | null; tz: string | null };

/** The rule a note's tags make, or null when it isn't one. */
const parse = (note: Note): Parsed | null => {
  if (!note.tags.includes("kind:template")) return null;
  const cycle = parseCycle(rawValue(note.tags, "every") ?? "");
  const next = date(rawValue(note.tags, "next"));
  if (!cycle || !next) return null;
  const zone = rawValue(note.tags, "tz");
  return {
    note,
    cycle,
    next,
    until: date(rawValue(note.tags, "until")),
    tz: zone && isTimeZone(zone) ? zone : null,
  };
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
  notes: Pick<ReturnType<typeof makeNotes>, "get" | "create" | "update">,
  { templates }: Pick<ReturnType<typeof makeTemplates>, "templates">,
) => {
  const parsed = Effect.flatMap(templates, (found) =>
    Effect.forEach(found, (t) => notes.get(t.id)).pipe(
      Effect.map((all) => all.flatMap((n) => parse(n) ?? [])),
    ),
  );

  // `into:` names a live page by id, else by exact title in any case; ambiguous or none is null.
  const resolveInto = (name: string) =>
    run(
      Effect.gen(function* () {
        const byId = yield* sql<{ id: string; title: string }>`
          SELECT n.id, n.title FROM notes n WHERE ${sql.literal(ALIVE)} AND n.id = ${name}`;
        if (byId[0]) return byId[0];
        const byTitle = yield* sql<{ id: string; title: string }>`
          SELECT n.id, n.title FROM notes n
          WHERE ${sql.literal(ALIVE)} AND lower(n.title) = ${name.toLowerCase()}`;
        return byTitle.length === 1 ? byTitle[0]! : null;
      }),
    );

  const targetOf = (rule: Parsed) =>
    Effect.gen(function* () {
      const into = rawValue(rule.note.tags, "into");
      if (into === null) {
        const parent = rule.note.parent_id;
        return parent ? yield* resolveInto(parent) : null;
      }
      return yield* resolveInto(into);
    });

  const describe = (rule: Parsed) =>
    Effect.map(targetOf(rule), (target): RecurringRule => ({
      id: rule.note.id,
      title: rule.note.title,
      cycle: printCycle(rule.cycle),
      next: rule.next,
      until: rule.until,
      tz: rule.tz,
      target,
      problem: target === null && rawValue(rule.note.tags, "into") !== null ? "into" : null,
    }));

  /**
   * The note `rule`'s `next` is for, under `target`, and `next` moved on: the note is the
   * schedule's, the template's revision `templateAuthor`'s. The caller holds the transaction.
   */
  const make = (rule: Parsed, target: { id: string } | null, templateAuthor: string) =>
    Effect.gen(function* () {
      const rendered = renderTemplate(rule.note, `${rule.next}T00:00`);
      const stampsDate =
        rawValue(rule.note.tags, "date") !== null ||
        /\{\{\s*date\s*\}\}/.test(rule.note.title + rule.note.body);
      const tags = [
        ...rendered.tags.filter((t) => {
          const name = propertyOf(t)?.name;
          return (
            !(RULE_PROPERTIES as readonly (string | undefined)[]).includes(name) &&
            !(stampsDate && name === "date")
          );
        }),
        ...(stampsDate ? [`date:${rule.next}`] : []),
      ];
      const made = yield* notes.create(
        { title: rendered.title, body: rendered.body, tags, parent_id: target?.id ?? null },
        SCHEDULE_AUTHOR,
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
        return yield* make(rule, target, SCHEDULE_AUTHOR);
      }).pipe(sql.withTransaction),
    );

  return {
    /** Every live recurring template, soonest first. */
    recurring: Effect.map(
      Effect.flatMap(parsed, (rules) => Effect.forEach(rules, describe)),
      (all) => all.toSorted((a, b) => a.next.localeCompare(b.next) || a.id.localeCompare(b.id)),
    ).pipe(run),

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
