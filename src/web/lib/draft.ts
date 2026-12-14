// What the editor form holds while a note is being written, and how it maps to a note's fields.
import { revisionContent } from "@/shared/revisions";
import { t } from "@/web/lib/lang";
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
    .map((x) => x.trim())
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
    saving: t.editor.status.saving,
    saved: t.editor.status.saved,
    local: t.editor.status.local,
    merged: t.editor.status.merged,
    conflict: t.editor.status.conflict,
    error: t.editor.status.error(error),
  })[state];
