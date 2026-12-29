import { hasRole, roleTag, withRole } from "@/modules/access/domain/roles";
import { normTags } from "@/modules/properties/domain/tags";

// Note templates: any live note tagged `kind:template`. A new note made from one gets its title,
// body and tags, with a few placeholders filled in. Pure, so the server and every client agree.
import { MAX_GROWN_LENGTH } from "./note-size";

/** The tag marking a note as a template. A bare `#template` is an ordinary tag. */
export const TEMPLATE_TAG = roleTag("template");

/** `tags` with the template role on or off, every other tag kept as it was. */
export const withTemplateRole = (tags: readonly string[], on: boolean) =>
  withRole(tags, "template", on);

/** Whether `note` carries the `kind:template` tag. */
export const isTemplateNote = (note: { tags: readonly string[] }) => hasRole(note.tags, "template");

export type TemplateFields = { title: string; body: string; tags: readonly string[] };

/** What a person gives when making a note from a template; any of it replaces the template's. */
export type TemplateOverrides = {
  title?: string | undefined;
  body?: string | undefined;
  tags?: readonly string[] | undefined;
};

const STAMP = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/;

/**
 * The date and time on the clock `now` was read from: an ISO string's own digits, so an offset
 * (`…-03:00`) keeps the person's local day instead of becoming UTC. Anything else is read as an
 * instant and shown in UTC. Undefined when it isn't a real date.
 */
export function readClock(now: string): { date: string; time: string } | undefined {
  const own = STAMP.exec(now.trim());
  const at = own ? new Date(`${own[1]}T${own[2]}:00Z`) : new Date(now);
  if (Number.isNaN(at.getTime())) return undefined;
  if (own) return { date: own[1]!, time: own[2]! };
  const iso = at.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{\s*(date|time|datetime|title)\s*\}\}/g, (token, name: string) => {
    return values[name] ?? token;
  });

/** Whether the note a template would make is past the limit, its title filled in over and over. */
export function templateOutgrows(
  template: TemplateFields,
  overrides: TemplateOverrides = {},
): boolean {
  const title = overrides.title?.trim() || template.title;
  const uses = (overrides.body || template.body).match(/\{\{\s*title\s*\}\}/g)?.length ?? 0;
  return uses * title.length > MAX_GROWN_LENGTH;
}

/**
 * The note a template makes at `now`: `{{date}}` (YYYY-MM-DD), `{{time}}` (HH:MM), `{{datetime}}`
 * and `{{title}}` (the title the new note gets) are filled, and any other `{{…}}` stays as typed
 * so code snippets survive. A given title or body replaces the template's; given tags join its
 * tags, without `kind:template`.
 */
export function renderTemplate(
  template: TemplateFields,
  now: string,
  overrides: TemplateOverrides = {},
): { title: string; body: string; tags: string[] } {
  const { date, time } = readClock(now) ?? readClock(new Date(0).toISOString())!;
  const clock = { date, time, datetime: `${date} ${time}` };
  const given = overrides.title?.trim();
  const title = given || fill(template.title, clock).trim();
  const body =
    overrides.body !== undefined && overrides.body !== "" ? overrides.body : template.body;
  const tags = normTags([...template.tags, ...(overrides.tags ?? [])]).filter(
    (t) => t !== TEMPLATE_TAG,
  );
  return { title, body: fill(body, { ...clock, title }), tags };
}

const two = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");

/** `at` in `timeZone` as an ISO string with its offset (`2026-03-02T09:05:44-03:00`). */
export function localNow(timeZone: string, at = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const clock = `${parts["year"]}-${parts["month"]}-${parts["day"]}T${parts["hour"]}:${parts["minute"]}:${parts["second"]}`;
  const offset = Math.round((Date.parse(`${clock}Z`) - at.getTime()) / 60_000);
  return `${clock}${offset < 0 ? "-" : "+"}${two(offset / 60)}:${two(offset % 60)}`;
}
