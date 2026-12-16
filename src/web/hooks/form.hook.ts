import { type FormIssue, formEntry, pageFor, type PadFormData } from "@/shared/forms";
import { newId } from "@/shared/ids";
import { dayIn } from "@/shared/properties";
import { api } from "@/web/lib/api";
import { session } from "@/web/lib/session";
import { outbox } from "@/web/lib/storage";
import { timeZone } from "@/web/lib/time-zone";

/** The day a date answer starts at and `today` means, in the zone this device reads dates in. */
export const formToday = () => dayIn(timeZone() ?? "UTC", Date.now());

/**
 * The note a block's `into` or `from` names, from `host` (the note holding the block). Another
 * than `this` needs the server.
 */
export async function namedPage(name: string, host: string) {
  if (name === "this") return pageFor(name, host, null, []);
  // A failure other than "no such id" (offline) fails the search below too.
  const byId = await api.get(name).catch(() => null);
  const byTitle = byId ? [] : await api.list({ q: name, limit: 50 });
  return pageFor(name, host, byId, byTitle);
}

/** The page entries go under: the form's note, or the one `into` names. */
async function pageOf(form: PadFormData, host: string): Promise<string> {
  const page = await namedPage(form.into, host);
  if (!page.ok) throw new Error(page.message);
  return page.id;
}

export type FormSubmitted =
  | { ok: true; id: string }
  | { ok: false; issues: FormIssue[]; failed?: undefined }
  | { ok: false; failed: string; issues?: undefined };

/**
 * Turns answers into a note through the outbox, so it works offline and is attributed like any
 * edit: the new note waits there until the server has it.
 */
export async function submitForm(
  form: PadFormData,
  host: string,
  answers: Readonly<Record<string, string>>,
): Promise<FormSubmitted> {
  const made = formEntry(form, answers, formToday());
  if (!made.ok) return { ok: false, issues: made.errors };
  try {
    const parent = await pageOf(form, host);
    const id = newId();
    outbox.save(id, { ...made.entry, parent_id: parent }, null);
    void session.sync();
    return { ok: true, id };
  } catch (e) {
    return { ok: false, failed: e instanceof Error ? e.message : String(e) };
  }
}
