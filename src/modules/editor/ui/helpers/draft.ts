import type { Note } from "@/app/ui/helpers/api";
import { mergeFields, type TitleConflict } from "@/modules/editor/ui/helpers/merge-fields";
// What the editor form holds while a note is being written, and how it maps to a note's fields.
import { revisionContent } from "@/modules/notes/domain/revisions";
import { type Fields, fieldsOf, type Outbox } from "@/modules/offline/ui/helpers/outbox";
import type { SyncResult, Syncer } from "@/modules/offline/ui/helpers/sync";
import { t } from "@/shared/ui/helpers/lang";

export type EditorDeps = {
  outbox: Outbox;
  syncer: Syncer;
  newId: () => string;
  onSynced?: (result: SyncResult) => void;
  autosaveMs?: number;
  modes?: { initial: () => EditorMode; chosen: (mode: EditorMode) => void };
};

/** How the body is shown: rendered, with boxes to tick, or as the markdown itself. */
export type EditorMode = "read" | "write";

export type EditorState = {
  /** Whether the editor is showing at all. */
  open: boolean;
  /** The saved note; null for a new note not saved yet. */
  current: Note | null;
  /** What the form holds. */
  draft: Draft;
  saveState: SaveState;
  saveError: string;
  showHistory: boolean;
  mode: EditorMode;
  /**
   * Counts the times the body was replaced from outside the editor (a newer copy from the server,
   * a merge, a restored revision): an editor mode keeping its own copy of the body resets when
   * it changes.
   */
  external: number;
  /** Set when a sync merged a note whose title was also renamed elsewhere. */
  titleConflict: TitleConflict | null;
};

export type EditorUi = Omit<EditorState, "current" | "draft">;

export const initialEditorUi = (): EditorUi => ({
  open: false,
  saveState: "",
  saveError: "",
  showHistory: false,
  mode: "write",
  external: 0,
  titleConflict: null,
});

export const settledSaveState = (
  conflict: boolean,
  titleConflict: TitleConflict | null | undefined,
  merged: boolean,
  dirty: boolean,
): SaveState =>
  conflict || titleConflict ? "conflict" : merged ? "merged" : dirty ? "pending" : "saved";

export const settledDraft = (sent: Fields, draft: Draft, note: Note, dirty: boolean): Draft =>
  toDraft(dirty ? mergeFields(sent, fromDraft(draft), note).fields : fieldsOf(note));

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
