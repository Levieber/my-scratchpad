import type { Note } from "@/app/ui/helpers/api";
// Offline editing. Every edit waits in the outbox (kept in localStorage) until the server has it,
// so nothing typed is lost to a dropped connection, a closed tab, or someone else's write: an
// edit carries the version it started from, and if the note changed since, the two are merged
// (sync.ts). Kept apart from React so it can be tested directly.
import { deriveTitle } from "@/modules/notes/domain/title";
import { upgraded } from "@/modules/offline/ui/helpers/stored-edits";
import { normTags } from "@/modules/properties/domain/tags";
import { hash } from "@/shared/domain/hash";

/**
 * What an edit sets. `parent_id` is the page a note goes under; an entry queued before pages
 * existed has none, which leaves the note where it is.
 */
export type Fields = {
  title: string;
  body: string;
  tags: string[];
  parent_id?: string | null;
};

/** The server's version an edit started from: its content to merge against, its version for If-Match. */
export type Base = Fields & { updated_at: string };

/** A note as it was known here: its version, and each text of it that is nobody else's change. */
export type Seen = { version: string; texts: readonly string[] };

type Save = {
  op: "save";
  id: string;
  seq: number;
  fields: Fields;
  /** Null: a note made here that the server hasn't seen yet. */
  base: Base | null;
  /** What each save sent and not answered held (`contentKey`), so the server may have it. */
  tried?: readonly string[];
  /** Its delete was taken back, and may have reached the server: it leaves the trash first. */
  back?: true;
};

type Delete = {
  op: "delete";
  id: string;
  seq: number;
  /** Of a note made here whose create was never answered: the only one this may delete. */
  tried?: readonly string[];
  /** What the person was deleting; an entry queued before this was kept has none. */
  seen?: Seen;
  /** What was typed and not sent, an edit again if the note stays. */
  edit?: Save;
};

export type Pending = Save | Delete;

export const fieldsOf = (n: Fields): Fields => ({
  title: n.title,
  body: n.body,
  tags: n.tags,
  ...(n.parent_id !== undefined && { parent_id: n.parent_id }),
});
export const baseOf = (n: Note): Base => ({ ...fieldsOf(n), updated_at: n.updated_at });

/**
 * A short name for what a note says, the same before the server fills in its title and tags as
 * after. Short because every create not answered yet keeps one in localStorage, whose room is small.
 */
export const contentKey = ({ title, body, tags }: Fields) =>
  hash(JSON.stringify([title.trim() || deriveTitle(body), body, normTags(tags)]));

// Never a note's updated_at, so a write sent with it is refused and goes through a merge.
const STALE = "stale";

/** An edit typed on top of `sent`, once the server answered that with `note`. */
function onTop(edit: Save, sent: Save, note: Note, merged: boolean): Save {
  const { tried: _, ...typed } = edit;
  const base = merged ? { ...sent.fields, updated_at: STALE } : baseOf(note);
  // It moves nothing unless it names another page: the note's, gone or changed since, is its own.
  const page = typed.fields.parent_id === sent.fields.parent_id && { parent_id: note.parent_id };
  return {
    ...typed,
    fields: { ...typed.fields, ...page },
    id: note.id,
    base: { ...base, ...page },
  };
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export class Outbox {
  private entries = new Map<string, Pending>();
  // The same array until something changes, so React can tell when it did (useSyncExternalStore).
  private snapshot: readonly Pending[] = [];
  private seq = 0;
  private listeners = new Set<() => void>();
  /** The last text saved from here in each note, which whoever deletes it knows. */
  private saved = new Map<string, [string]>();
  /** What was typed in notes now deleted and never sent, which the trash doesn't have, for Undo. */
  private gone = new Map<string, Save>();

  constructor(
    private storage: Storage | null,
    private key = "pad-outbox",
  ) {
    try {
      for (const p of JSON.parse(storage?.getItem(key) ?? "[]") as Pending[]) {
        this.entries.set(p.id, upgraded(p));
        this.seq = Math.max(this.seq, p.seq);
      }
    } catch {}
    this.snapshot = [...this.entries.values()];
  }

  all = (): readonly Pending[] => this.snapshot;
  get = (id: string): Pending | undefined => this.entries.get(id);

  /**
   * What was typed in the note and waits here, behind its delete too; not in one made here, which
   * has nothing to merge with what the server holds.
   */
  typed(id: string): Fields | undefined {
    const waiting = this.entries.get(id);
    if (waiting?.op !== "delete") return waiting?.fields;
    return waiting.edit?.base ? waiting.edit.fields : undefined;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  /**
   * Queues the editor's content. An edit already waiting keeps its base, as it started from there,
   * and its page, unless this one moves the note: `base` is what it was read as, and a note moved
   * elsewhere meanwhile isn't moved by typing in it.
   */
  save(id: string, { parent_id, ...typed }: Fields, base: Base | null) {
    const waiting = this.entries.get(id);
    const unsent =
      waiting?.op === "delete" && base && waiting.edit?.base ? waiting.edit : undefined;
    // Typed in again while its delete waits, a note goes on from what was typed in it before.
    const prev = waiting?.op === "save" ? waiting : unsent;
    const moves = parent_id !== base?.parent_id;
    const page = prev && !moves ? prev.fields.parent_id : parent_id;
    const fields = { ...typed, ...(page !== undefined && { parent_id: page }) };
    const { tried, back } = prev ?? {};
    const more = { ...(tried && { tried }), ...(back && { back }) };
    this.set({ op: "save", id, seq: ++this.seq, fields, base: prev ? prev.base : base, ...more });
  }

  /** Stores that a create of `sent` is about to leave, before it can get lost on its way back. */
  trying(sent: Pending) {
    const cur = this.entries.get(sent.id);
    if (cur?.op !== "save" || sent.op !== "save") return;
    const tried = new Set(cur.tried).add(contentKey(sent.fields));
    if (tried.size !== cur.tried?.length) this.set({ ...cur, tried: [...tried] });
  }

  /** Queues a delete of a note as it was read (`base`), or as the edit waiting for it knew it. */
  delete(id: string, base: Base | null = null) {
    const prev = this.entries.get(id);
    this.gone.delete(id);
    // Made here and never sent: a note the server has under this id is another one.
    if (prev?.op === "save" && !prev.base && !prev.tried) {
      this.gone.set(id, prev);
      this.entries.delete(id);
      this.persist();
      return;
    }
    const edit = prev?.op === "save" ? prev : prev?.edit;
    if (prev && !(prev.op === "save" && prev.base) && prev.tried) {
      this.set({ op: "delete", id, seq: ++this.seq, tried: prev.tried, ...(edit && { edit }) });
      return;
    }
    // A list shows a note with the edit waiting for it under the version the server has by then.
    const read = prev?.op === "save" ? prev.base : base;
    const before = prev?.op === "delete" ? prev.seen : undefined;
    const sent = [...(edit?.tried ?? []), ...(this.saved.get(id) ?? [])];
    const texts = new Set([...(before?.texts ?? []), ...sent]);
    for (const known of [read, edit?.base, edit?.fields]) if (known) texts.add(contentKey(known));
    const version = read?.updated_at ?? before?.version;
    this.set({
      op: "delete",
      id,
      seq: ++this.seq,
      ...(version && { seen: { version, texts: [...texts] } }),
      ...(edit && { edit }),
    });
  }

  /**
   * Takes back the delete of `note`, sent or not. Whether it reached the server can't be known
   * without an answer, so this is an edit that waits like any other, and restores the note first.
   */
  undelete(note: Note) {
    const prev = this.entries.get(note.id);
    // Left alone by its delete, and what was typed in it is an edit again.
    if (prev?.op === "save") return;
    const unsent = prev?.edit ?? this.gone.get(note.id);
    this.gone.delete(note.id);
    const edit = unsent ?? { op: "save", id: note.id, fields: fieldsOf(note), base: baseOf(note) };
    this.set({ ...edit, seq: ++this.seq, back: true });
  }

  /**
   * After the server accepted `sent` (answering `note`): forget it, unless a newer edit came in
   * meanwhile. That edit was typed on top of `sent`, so the server's answer is its base now —
   * unless the server merged in someone else's changes, which the edit doesn't have: then the
   * next write must be refused and merged too.
   */
  settle(sent: Pending, note: Note | null, merged: boolean) {
    if (note && note.id !== sent.id) this.follow(sent.id, note.id);
    if (note && sent.op === "save" && !merged) this.saved.set(note.id, [contentKey(note)]);
    const cur = this.entries.get(sent.id);
    if (!cur) return;
    if (cur.seq === sent.seq) {
      const edit = cur.op === "delete" ? cur.edit : undefined;
      this.entries.delete(sent.id);
      // Left alone by its delete, the note is edited as it was going to be.
      if (edit && note) return this.set({ ...edit, seq: ++this.seq });
      if (edit) this.gone.set(sent.id, edit);
      this.persist();
      return;
    }
    if (sent.op !== "save" || !note) return;
    if (note.id !== sent.id) this.entries.delete(sent.id);
    const typed = cur.op === "save" ? cur : cur.edit?.seq === sent.seq ? undefined : cur.edit;
    const next = typed && onTop(typed, sent, note, merged);
    if (cur.op === "save") this.set(next!);
    else {
      const base = merged ? { ...sent.fields, updated_at: STALE } : baseOf(note);
      const texts = new Set([...(cur.seen?.texts ?? []), contentKey(base)]);
      this.set({
        op: "delete",
        id: note.id,
        seq: cur.seq,
        seen: { version: base.updated_at, texts: [...texts] },
        ...(next && { edit: next }),
      });
    }
  }

  /**
   * The page queued as `from` was saved as `to`: what is waiting to go under it goes with it. A note
   * already under `from` on the server stays there.
   */
  private follow(from: string, to: string) {
    const under = (p: Save): Save =>
      p.fields.parent_id === from && p.base?.parent_id !== from
        ? { ...p, fields: { ...p.fields, parent_id: to } }
        : p;
    for (const p of this.snapshot) {
      const next = p.op === "save" ? under(p) : p.edit ? { ...p, edit: under(p.edit) } : p;
      if (next !== p) this.set(next);
    }
  }

  /** Keeps the list under `key` from here on: the account it belongs to became known. */
  keepAt(key: string) {
    if (key === this.key) return;
    const before = this.key;
    this.key = key;
    if (!this.entries.size) return;
    if (this.persist()) this.storage?.removeItem(before);
  }

  /**
   * Takes over edits another list held, and answers those it didn't take: the `busy` ones, and any
   * to a note with one waiting here, which has to be sent first.
   */
  adopt(left: readonly Pending[], busy: (edit: Pending) => boolean): Pending[] {
    const taken = left.filter((p) => !busy(p) && !this.entries.has(p.id));
    if (!taken.length) return [...left];
    for (const p of taken) this.entries.set(p.id, { ...upgraded(p), seq: ++this.seq });
    // Not stored here, they stay where they are: sent twice rather than lost with this tab.
    return this.persist() ? left.filter((p) => !taken.includes(p)) : [...left];
  }

  private set(p: Pending) {
    this.entries.set(p.id, p);
    this.persist();
  }

  /** Whether the list is stored, so it outlives the tab. */
  private persist(): boolean {
    this.snapshot = [...this.entries.values()];
    let stored = false;
    try {
      // An empty list is no list: a closed tab leaves nothing behind.
      if (this.entries.size) this.storage?.setItem(this.key, JSON.stringify(this.all()));
      else this.storage?.removeItem(this.key);
      stored = this.storage !== null;
    } catch {}
    this.listeners.forEach((fn) => fn());
    return stored;
  }
}
