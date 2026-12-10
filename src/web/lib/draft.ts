// What the editor form holds while a note is being written, and how it maps to a note's fields.
import { revisionContent } from "@/shared/revisions";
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
