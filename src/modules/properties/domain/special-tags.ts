import type { Role } from "@/modules/access/domain/roles";
// The tags the app itself acts on, as documentation shows them. Keyed by the roles and the
// schedule's properties, so one added there doesn't compile until it is explained here.
import type { SCHEDULE_PROPERTIES } from "@/modules/notes/domain/recurrence";

export type SpecialTag = `kind:${Role}` | `${(typeof SCHEDULE_PROPERTIES)[number]}:`;

export const SPECIAL_TAGS: Record<SpecialTag, string> = {
  "kind:space": "makes the note a Space, a top-level area listed on the home page",
  "kind:records":
    "makes it a page of records: the notes under it stay out of everyday lists, and a search or the page itself still finds them",
  "kind:template": "makes it a template that new notes can start from",
  "every:":
    "on a template, how often a note is made from it: `daily`, `weekly`, `monthly`, `yearly`, or a number and a unit (`3d`, `2w`, `6m`, `2y`)",
  "next:": "on a template with `every:`, the date of the next note (`next:2026-12-31`)",
  "until:": "the last date a schedule makes a note for",
  "tz:": "the time zone a schedule's dates are read in (`tz:america/sao_paulo`)",
  "into:": "the page a schedule's notes are made under, by its id or title",
  "anchor:":
    "the day of the month a schedule started on, written by the server when a shorter month moved it; leave it as it is",
};
