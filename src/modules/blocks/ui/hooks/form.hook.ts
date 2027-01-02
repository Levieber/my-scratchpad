import { Unsettled } from "@/app/ui/helpers/api";
import { refusal } from "@/app/ui/helpers/failures";
import { timeZone } from "@/app/ui/helpers/time-zone";
import {
  type FormIssue,
  formEntry,
  pageFor,
  type PadFormData,
} from "@/modules/blocks/domain/forms";
import { session } from "@/modules/editor/ui/helpers/session";
import { notesNamed } from "@/modules/notes/ui/hooks/named.hook";
import { outbox } from "@/modules/offline/ui/helpers/storage";
import { newId } from "@/shared/domain/ids";
import { today } from "@/shared/domain/time-zone";
import { wordRule } from "@/shared/i18n";
import { dictionary } from "@/shared/ui/helpers/lang";

/** The day a date answer starts at and `today` means, in the zone this device reads dates in. */
export const formToday = () => today(timeZone());

/**
 * The note a block's `into` or `from` names, from `host` (the note holding the block). Another
 * than `this` needs the server's word on a title, now or kept: an entry put under the one page this
 * device knows could be in the wrong one, and nobody would notice.
 */
export async function namedPage(name: string, host: string) {
  if (name === "this") return { ...pageFor(name, host, null, []), doubt: null };
  const { byId, byTitle, doubt, whole } = await notesNamed(name);
  const page = pageFor(name, host, byId, byTitle);
  const unsettled = page.ok
    ? page.id !== byId?.id && !whole
    : page.reason === "none" && doubt !== null;
  if (unsettled) throw doubt;
  return { ...page, doubt };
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
    if (!page.ok) {
      // One of several may have been renamed elsewhere, where a waiting edit leaves it in doubt.
      const inDoubt = page.doubt instanceof Unsettled;
      return { ok: false, failed: inDoubt ? refusal(page.doubt) : wordRule(dictionary, page) };
    }
    const id = newId();
    outbox.save(id, { ...made.entry, parent_id: page.id }, null);
    void session.sync();
    return { ok: true, id };
  } catch (e) {
    return { ok: false, failed: refusal(e) };
  }
}
