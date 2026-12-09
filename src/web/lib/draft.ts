// What the editor form holds while a note is being written, and how it maps to a note's fields.
import { isReference, REFERENCE_TAG } from "@/shared/reference";
import { revisionContent } from "@/shared/revisions";
import { editTags } from "@/shared/tags";
import type { Fields } from "@/web/lib/outbox";

export type Draft = { title: string; body: string; tags: string };

export const emptyDraft: Draft = { title: "", body: "", tags: "" };

export const toDraft = (n: Fields): Draft => {
  const { title, body, tags } = revisionContent(n);
  return { title, body, tags: tags.join(", ") };
};

const tagsOf = (text: string) =>
  text
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

export const fromDraft = (d: Draft): Fields => ({
  title: d.title,
  body: d.body,
  tags: tagsOf(d.tags),
});

/** Whether the draft's tags make it a reference: the editor's Reference toggle shows it. */
export const draftIsReference = (d: Draft) => isReference(tagsOf(d.tags));

/** The draft's tags with the reference tag added or taken off, as the toggle sets them. */
export const referenceTags = (d: Draft, on: boolean) =>
  editTags(tagsOf(d.tags), on ? { add: [REFERENCE_TAG] } : { remove: [REFERENCE_TAG] }).join(", ");

export type SaveState =
  | ""
  | "pending"
  | "saving"
  | "saved"
  | "local"
  | "merged"
  | "conflict"
  | "error";

/** What the footer says about the open note's save; `error` carries the reason. */
export const saveLabel = (state: SaveState, error: string) =>
  ({
    "": "",
    pending: "…",
    saving: "saving…",
    saved: "saved",
    local: "saved on this device · syncs when online",
    merged: "merged with changes made elsewhere",
    conflict: "edited elsewhere too: both versions kept between <<<<<<< and >>>>>>>",
    error: `not saved: ${error}`,
  })[state];
