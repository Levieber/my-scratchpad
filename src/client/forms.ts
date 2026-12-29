// Submitting a note's form for the CLI and MCP: the form is read from the note, the answers become
// a note through the shared rules (blocks/domain/forms.ts), and that note is created under the form's
// page through the API like any other. The PWA does the same steps through its outbox.
import * as Effect from "effect/Effect";

import { ApiError, type Client } from "@/client/client";
import { formsInBody } from "@/modules/blocks/domain/components";
import { type FormIssue, formEntry, pageFor } from "@/modules/blocks/domain/forms";
import { dayIn } from "@/modules/properties/domain/properties";
import type { AnsweredNote } from "@/shared/domain/domain";

export type Submitted = { ok: true; note: AnsweredNote } | { ok: false; errors: FormIssue[] };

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

  const named =
    form.into === "this" ? { byId: null, byTitle: [] } : yield* client.pagesNamed(form.into);
  const page = pageFor(form.into, host.id, named.byId, named.byTitle);
  if (!page.ok) return yield* new ApiError({ status: 404, message: page.message });

  const note = yield* client.create({ ...made.entry, parent_id: page.id });
  return { ok: true, note } satisfies Submitted;
});
