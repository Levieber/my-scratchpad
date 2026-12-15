import { hasRole, roleTag } from "./roles";
// Note templates: any live note tagged `kind:template`. A new note made from one gets its title,
// body and tags, with a few placeholders filled in. Pure, so the server and every client agree.
import { normTags } from "./tags";

/** The tag marking a note as a template. A bare `#template` is an ordinary tag. */
export const TEMPLATE_TAG = roleTag("template");

/** `tags` with the template role on or off, every other tag kept as it was. */
export const withTemplateRole = (tags: readonly string[], on: boolean) => [
  ...tags.filter((t) => t.toLowerCase() !== TEMPLATE_TAG),
  ...(on ? [TEMPLATE_TAG] : []),
];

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
 * instant and shown in UTC.
 */
export function clockOf(now: string): { date: string; time: string } {
  const own = STAMP.exec(now.trim());
  if (own) return { date: own[1]!, time: own[2]! };
  const at = new Date(now);
  const iso = Number.isNaN(at.getTime()) ? new Date(0).toISOString() : at.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** Whether `now` is something `clockOf` reads: a real ISO date with a time, or any parsable instant. */
export function isReadableNow(now: string): boolean {
  const own = STAMP.exec(now.trim());
  return !Number.isNaN((own ? new Date(`${own[1]}T${own[2]}:00Z`) : new Date(now)).getTime());
}

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{\s*(date|time|datetime|title)\s*\}\}/g, (token, name: string) => {
    const value = values[name];
    return value === undefined ? token : value;
  });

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
  const { date, time } = clockOf(now);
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

const two = (n: number) => String(Math.abs(n)).padStart(2, "0");

/** `at` as an ISO string on this device's clock, with its offset (`2026-03-02T09:05:44-03:00`). */
export function localNow(at = new Date()): string {
  const offset = -at.getTimezoneOffset();
  return (
    `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}` +
    `T${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}` +
    `${offset < 0 ? "-" : "+"}${two(Math.trunc(offset / 60))}:${two(offset % 60)}`
  );
}
