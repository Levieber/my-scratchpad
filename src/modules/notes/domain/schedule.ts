import { rawValue } from "@/modules/properties/domain/properties";
// What a recurring template's tags say, read whole: the schedule they make, and what is wrong with
// it. The server runs what this reads, so a schedule told to be right is one that makes notes.
import { closest } from "@/shared/domain/closest";
import type { Problem, ProblemCode } from "@/shared/domain/problems";
import { isTimeZone } from "@/shared/domain/time-zone";

import { type Cycle, endedSchedule, isDate, NAMED_CYCLES, parseCycle } from "./recurrence";

export type Schedule = {
  /** Null when `every:` or `next:` can't be read or isn't there: no note is made until it is. */
  cycle: Cycle | null;
  next: string | null;
  until: string | null;
  tz: string | null;
  problems: Problem[];
};

/** The schedule of a `kind:template` note with `every:` or `next:`; null for any other, and for one that ended. */
export function readSchedule(tags: readonly string[]): Schedule | null {
  if (!tags.includes("kind:template") || endedSchedule(tags)) return null;
  const written = (name: string) => rawValue(tags, name);
  const [every, next, until, tz] = [
    written("every"),
    written("next"),
    written("until"),
    written("tz"),
  ];
  if (every === null && next === null) return null;

  const problems: Problem[] = [];
  const tell = (code: ProblemCode, field: string, message: string, suggestion?: string) =>
    problems.push({ code, field, message, ...(suggestion && { suggestion }) });
  const date = (field: string, value: string | null, effect: string) => {
    if (value === null || isDate(value)) return value;
    tell(
      "scheduleInvalid",
      field,
      `"${field}:${value}" isn't a date, so ${effect}. Write it as ${field}:YYYY-MM-DD.`,
    );
    return null;
  };

  const cycle = every === null ? null : parseCycle(every);
  if (every === null)
    tell(
      "scheduleMissing",
      "every",
      'The schedule has no "every:", so no note is made. Add how often, such as every:monthly.',
    );
  else if (!cycle) {
    const near = closest(every, NAMED_CYCLES);
    tell(
      "scheduleInvalid",
      "every",
      `"every:${every}" isn't how often a note can be made, so none is. ${
        near
          ? `Did you mean "${near}"?`
          : `Write ${NAMED_CYCLES.join(", ")}, or a number and d, w, m or y, such as 2w.`
      }`,
      near,
    );
  }
  if (next === null)
    tell(
      "scheduleMissing",
      "next",
      'The schedule has no "next:", so no note is made. Add the day of the next one, as next:YYYY-MM-DD.',
    );
  const zone = tz !== null && isTimeZone(tz) ? tz : null;
  if (tz !== null && !zone)
    tell(
      "scheduleInvalid",
      "tz",
      `"tz:${tz}" isn't a time zone, so the server's is used. Write one as tz:america/sao_paulo.`,
    );
  return {
    cycle,
    next: date("next", next, "no note is made"),
    until: date("until", until, "the schedule doesn't end"),
    tz: zone,
    problems,
  };
}

/** An `into:` that doesn't name one live page; `found` is how many it names. */
export const intoProblem = (into: string, found: number): Problem => ({
  code: "scheduleTarget",
  field: "into",
  message: found
    ? `"into:${into}" names ${found} pages, so no note is made. Write the id of one.`
    : `"into:${into}" names no live page, so no note is made until it does.`,
});
