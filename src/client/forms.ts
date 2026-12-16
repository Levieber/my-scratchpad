// Submitting a note's form for the CLI and MCP: the form is read from the note, the answers become
// a note through the shared rules (shared/forms.ts), and that note is created under the form's
// page through the API like any other. The PWA does the same steps through its outbox.
import * as Effect from "effect/Effect";

import { ApiError, type Client } from "@/client/client";
import { formsInBody } from "@/shared/components";
import type { Note } from "@/shared/domain";
import { type FormIssue, formEntry, pageFor, titleSearch } from "@/shared/forms";
import { NOTE_ID } from "@/shared/ids";
import { dayIn } from "@/shared/properties";

export type Submitted = { ok: true; note: Note } | { ok: false; errors: FormIssue[] };

const PAGE = 500;

/** Every note that could be titled `name`: all of them, so two of one title are both seen. */
const notesTitled = Effect.fnUntraced(function* (client: Client["Service"], name: string) {
  const found: Note[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const q = titleSearch(name);
    const notes = yield* client.list({ q, records: true, limit: PAGE, offset });
    found.push(...notes);
    if (notes.length < PAGE) return found;
  }
});

/**
 * Fills in, through `client`, the `form`th (1-based) form of note `noteId` with `answers`. Wrong answers come back as
 * `{ ok: false, errors }` for the caller to show; a note, form or page that isn't there fails with
 * an `ApiError`.
 */
export const submitForm = Effect.fn("submitForm")(function* (
  client: Client["Service"],
  noteId: string,
  answers: Readonly<Record<string, string>>,
  options: { form?: number | undefined; tz?: string | undefined } = {},
) {
  const host = yield* client.get(noteId);
  const forms = formsInBody(host.body);
  const at = (options.form ?? 1) - 1;
  const form = forms[at];
  if (!form)
    return yield* new ApiError({
      status: 404,
      message: forms.length
        ? `The note has ${forms.length} form${forms.length === 1 ? "" : "s"}; there is no form ${at + 1}`
        : "The note holds no pad-form block",
    });

  const made = formEntry(form, answers, dayIn(options.tz ?? "UTC", Date.now()));
  if (!made.ok) return { ok: false, errors: made.errors } satisfies Submitted;

  const byId =
    form.into !== "this" && NOTE_ID.test(form.into)
      ? yield* client.get(form.into).pipe(Effect.orElseSucceed(() => null))
      : null;
  const byTitle = form.into === "this" || byId ? [] : yield* notesTitled(client, form.into);
  const page = pageFor(form.into, host.id, byId, byTitle);
  if (!page.ok) return yield* new ApiError({ status: 404, message: page.message });

  const note = yield* client.create({ ...made.entry, parent_id: page.id });
  return { ok: true, note } satisfies Submitted;
});
