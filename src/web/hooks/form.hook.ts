import {
  type FormIssue,
  formEntry,
  pageFor,
  type PadFormData,
} from "@/modules/blocks/domain/forms";
import { dayIn } from "@/modules/properties/domain/properties";
import { newId } from "@/shared/domain/ids";
import { wordRule } from "@/shared/i18n";
import { api } from "@/web/lib/api";
import { refusal } from "@/web/lib/failures";
import { dictionary } from "@/web/lib/lang";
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
  const { byId, byTitle } = await api.pagesNamed(name);
  return pageFor(name, host, byId, byTitle);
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
    // The page entries go under: the form's note, or the one `into` names.
    const page = await namedPage(form.into, host);
    if (!page.ok) return { ok: false, failed: wordRule(dictionary, page) };
    const id = newId();
    outbox.save(id, { ...made.entry, parent_id: page.id }, null);
    void session.sync();
    return { ok: true, id };
  } catch (e) {
    return { ok: false, failed: refusal(e) };
  }
}
