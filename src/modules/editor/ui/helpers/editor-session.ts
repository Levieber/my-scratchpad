// The open note: what the editor shows, autosaving it through the outbox, and what the server
// answers for it. A plain class, like Outbox and Syncer, so it is tested without React; the editor
// reads it through useEditor (editor/ui/hooks/editor.hook.ts).
import type { FullRevision, Note } from "@/app/ui/helpers/api";
import {
  type Draft,
  type EditorDeps,
  type EditorMode,
  type EditorState,
  emptyDraft,
  fromDraft,
  initialEditorUi,
  settledDraft,
  settledSaveState,
  toDraft,
} from "@/modules/editor/ui/helpers/draft";
import { baseOf, type Pending } from "@/modules/offline/ui/helpers/outbox";
import { localNote } from "@/modules/offline/ui/helpers/pending";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";

export type { EditorMode, EditorState };

export class EditorSession {
  private latest = { current: null as Note | null, draft: emptyDraft, dirty: false };
  private parent: string | null = null;
  private ui = initialEditorUi();
  private snapshot: EditorState = this.state();
  private timer: ReturnType<typeof setTimeout> | undefined;
  // Monotonic counter incremented on open/create/close/remove so a slow earlier open() can't
  // overwrite a newer open() or close() after rapid Back/Forward navigation.
  /** Changes each time another note, a new one or none takes the editor. */
  openSeq = 0;
  private listeners = new Set<() => void>();
  private deps: Required<EditorDeps>;

  constructor(deps: EditorDeps) {
    this.deps = {
      onSynced: () => {},
      autosaveMs: 600,
      modes: { initial: () => "read", chosen: () => {} },
      ...deps,
    };
    deps.syncer.onSettled(this.settled);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  /** Sends the outbox. What the server answers for the open note arrives through `settled`. */
  sync = async () => {
    const open = this.latest.current;
    if (open && this.deps.outbox.get(open.id)) this.set({ saveState: "saving" });
    const result = await this.deps.syncer.run();
    const cur = this.latest.current;
    if (cur && this.deps.outbox.get(cur.id) && !this.latest.dirty) {
      if (result.status === "offline") this.set({ saveState: "local" });
      if (result.status === "error") this.set({ saveError: result.message, saveState: "error" });
    }
    this.deps.onSynced(result);
    return result;
  };

  private settled = ({ sent, note, merged, conflict, titleConflict }: Outcome) => {
    const l = this.latest;
    if (!note || sent.op !== "save" || (l.current?.id !== sent.id && l.current?.id !== note.id))
      return;
    const waiting = this.deps.outbox.get(note.id) ?? this.deps.outbox.get(sent.id);
    // A newer edit still waiting was typed on top of this one; it carries the merge onward.
    if (!waiting && merged) {
      l.draft = settledDraft(sent.fields, l.draft, note, l.dirty);
      this.ui.external++;
    }
    if (titleConflict) this.ui.titleConflict = titleConflict;
    l.current = note;
    if (!waiting) this.ui.saveState = settledSaveState(conflict, titleConflict, merged, l.dirty);
    this.emit();
  };

  /** Queues what the editor shows. Synchronous, so a tab being closed still keeps the edit. */
  commit = () => {
    const l = this.latest;
    clearTimeout(this.timer);
    if (!l.dirty) return;
    l.dirty = false;
    const { current, draft } = l;
    if (!current && !draft.body.trim() && !draft.title.trim()) return;
    const fields = { ...fromDraft(draft), parent_id: current ? current.parent_id : this.parent };
    if (current) {
      this.deps.outbox.save(current.id, fields, baseOf(current));
    } else {
      // A new note gets its id here, so it can be edited, listed and deleted before it syncs.
      const note = localNote(this.deps.newId(), fields);
      l.current = note;
      this.emit();
      this.deps.outbox.save(note.id, fields, null);
    }
  };

  save = async () => {
    this.commit();
    await this.sync();
  };

  /** A change in the form; saved once typing pauses. */
  edit = (patch: Partial<Draft>) => {
    this.latest.draft = { ...this.latest.draft, ...patch };
    if (patch.title !== undefined && this.ui.titleConflict?.title === patch.title)
      this.ui.titleConflict = null;
    this.latest.dirty = true;
    this.ui.saveState = "pending";
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), this.deps.autosaveMs);
    this.emit();
  };

  /** Applies the competing title reported by a concurrent rename and clears the banner row. */
  applyOtherTitle = () => {
    const other = this.ui.titleConflict;
    if (!other) return;
    this.ui.titleConflict = null;
    this.edit({ title: other.title });
  };

  /** Dismisses the competing title notice while keeping the current title. */
  dismissTitleConflict = () => {
    if (!this.ui.titleConflict) return;
    this.set({ titleConflict: null });
  };

  /** Read or Write; the choice is remembered for the next note opened. */
  setMode = (mode: EditorMode) => {
    this.deps.modes.chosen(mode);
    this.set({ mode });
  };

  /** Leaving a note never waits for the network: the edit is safe in the outbox either way. */
  flush = () => {
    if (!this.latest.dirty) return;
    this.commit();
    void this.sync();
  };

  /**
   * Opens the note `load` reads (from the server, or what this device knows), as the outbox has
   * it if an edit is waiting. A failure to load is the caller's.
   */
  open = async (load: () => Promise<Note>) => {
    const seq = ++this.openSeq;
    this.flush();
    const note = await load();
    if (seq !== this.openSeq) return;
    const waiting = this.deps.outbox.get(note.id);
    this.display(note, toDraft(this.deps.outbox.typed(note.id) ?? note));
    this.set({ saveState: waiting ? "local" : "" });
  };

  /**
   * A new note, empty or holding `body`, at the top or under `parent`, with optional `tags` and
   * `title`. Nothing is saved until the person writes in it.
   */
  create = (body = "", parent: string | null = null, tags = "", title = "") => {
    this.openSeq++;
    this.flush();
    this.parent = parent;
    this.display(null, { ...emptyDraft, title, body, tags });
    this.set({ saveState: "" });
  };

  /** A new note holding `text` (what another app shared, or a template made), saved straight away. */
  createSaved = (text: string, tags = "", title = "") => {
    this.create(text, null, tags, title);
    this.latest.dirty = true;
    return this.save();
  };

  private display(note: Note | null, draft: Draft) {
    Object.assign(this.latest, { current: note, draft });
    this.set({
      showHistory: false,
      open: true,
      titleConflict: null,
      mode: note ? this.deps.modes.initial() : "write",
    });
  }

  close = () => {
    this.openSeq++;
    this.flush();
    if (this.ui.open) this.set({ open: false, titleConflict: null });
  };

  /** Deletes `note`, or the open one (which may be a new note never saved). */
  remove = (note = this.latest.current) => {
    if (!note || note.id === this.latest.current?.id) {
      // What was typed last waits as an edit, in case the note stays.
      if (note) this.commit();
      this.openSeq++;
      clearTimeout(this.timer);
      this.latest.dirty = false;
      this.latest.current = null;
      this.set({ open: false, titleConflict: null });
    }
    if (note) {
      this.deps.outbox.delete(note.id, baseOf(note));
      void this.sync();
    }
  };

  toggleHistory = async () => {
    if (this.ui.showHistory) this.set({ showHistory: false });
    else {
      // So the latest revision is what's on screen.
      this.commit();
      await this.sync();
      this.set({ showHistory: true });
    }
  };

  restore = (r: FullRevision) => {
    this.ui.showHistory = false;
    this.ui.external++;
    this.edit(toDraft(r));
  };

  /**
   * The server's copy of the open note, from a refresh: it replaces what the editor shows only if
   * it is newer (an answer can arrive late, after a save already moved the note on) and nothing
   * here is waiting to be saved.
   */
  receive = (fresh: Note) => {
    const { current, dirty } = this.latest;
    if (!current || fresh.id !== current.id || dirty || this.deps.outbox.get(current.id)) return;
    if (Date.parse(fresh.updated_at) <= Date.parse(current.updated_at)) return;
    this.latest.current = fresh;
    this.latest.draft = toDraft(fresh);
    this.ui.external++;
    this.emit();
  };

  /**
   * Whether `edit`, left by a closed tab, can't be taken over yet: it is to the open note, and
   * would replace what was typed there, or delete it while it is shown.
   */
  keeps = (edit: Pending) =>
    this.ui.open &&
    edit.id === this.latest.current?.id &&
    (this.latest.dirty || edit.op === "delete");

  /** Shows the open note's edit among those just taken over, as opening the note would. */
  showLeft = (edits: readonly Pending[]) => {
    const edit = edits.find((p) => p.id === this.latest.current?.id);
    if (edit?.op !== "save") return;
    this.latest.draft = toDraft(edit.fields);
    this.ui.external++;
    this.set({ saveState: "local" });
  };

  private set(patch: Partial<typeof this.ui>) {
    Object.assign(this.ui, patch);
    this.emit();
  }

  private state(): EditorState {
    return { ...this.ui, current: this.latest.current, draft: this.latest.draft };
  }

  private emit() {
    this.snapshot = this.state();
    this.listeners.forEach((fn) => fn());
  }
}
