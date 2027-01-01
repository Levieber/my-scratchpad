import type { Note } from "@/app/ui/helpers/api";
// Offline editing. Every edit waits in the outbox (kept in localStorage) until the server has it,
// so nothing typed is lost to a dropped connection, a closed tab, or someone else's write: an
// edit carries the version it started from, and if the note changed since, the two are merged
// (sync.ts). Kept apart from React so it can be tested directly.
import { withStoredKind } from "@/modules/notes/domain/reference";
import { deriveTitle } from "@/modules/notes/domain/title";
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

export type Pending =
  /** `base` null: a note made here that the server hasn't seen yet. */
  | {
      op: "save";
      id: string;
      seq: number;
      fields: Fields;
      base: Base | null;
      /** What each create sent and not answered held (`contentKey`), so the server may have it. */
      tried?: readonly string[];
    }
  | {
      op: "delete";
      id: string;
      seq: number;
      /** Of a note made here whose create was never answered: the only one this may delete. */
      tried?: readonly string[];
    };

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

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Fields as this device stored them. An edit queued before kinds were retired carries a
 * `kind` beside tags read before the migration gave every reference its tag: the kind becomes the
 * tag again, or sending those tags would take it off.
 */
const current = ({ kind, ...rest }: Fields & { kind?: unknown }): Fields => ({
  ...rest,
  tags: withStoredKind(rest.tags, kind),
});

function upgraded(p: Pending): Pending {
  if (p.op !== "save") return p;
  const { base } = p;
  return {
    ...p,
    fields: current(p.fields),
    base: base && { ...current(base), updated_at: base.updated_at },
  };
}

export class Outbox {
  private entries = new Map<string, Pending>();
  // The same array until something changes, so React can tell when it did (useSyncExternalStore).
  private snapshot: readonly Pending[] = [];
  private seq = 0;
  private listeners = new Set<() => void>();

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
    const prev = this.entries.get(id);
    const moves = parent_id !== base?.parent_id;
    const page = prev?.op === "save" && !moves ? prev.fields.parent_id : parent_id;
    const fields = { ...typed, ...(page !== undefined && { parent_id: page }) };
    const kept = prev?.op === "save" ? prev.base : base;
    const tried = prev?.op === "save" ? prev.tried : undefined;
    this.set({ op: "save", id, seq: ++this.seq, fields, base: kept, ...(tried && { tried }) });
  }

  /** Stores that a create of `sent` is about to leave, before it can get lost on its way back. */
  trying(sent: Pending) {
    const cur = this.entries.get(sent.id);
    if (cur?.op !== "save" || sent.op !== "save") return;
    const tried = new Set(cur.tried).add(contentKey(sent.fields));
    if (tried.size !== cur.tried?.length) this.set({ ...cur, tried: [...tried] });
  }

  delete(id: string) {
    const prev = this.entries.get(id);
    // Made here and never sent: a note the server has under this id is another one.
    if (prev?.op === "save" && !prev.base && !prev.tried) {
      this.entries.delete(id);
      this.persist();
      return;
    }
    const tried = prev && !(prev.op === "save" && prev.base) ? prev.tried : undefined;
    this.set({ op: "delete", id, seq: ++this.seq, ...(tried && { tried }) });
  }

  /**
   * After the server accepted `sent` (answering `note`): forget it, unless a newer edit came in
   * meanwhile. That edit was typed on top of `sent`, so the server's answer is its base now —
   * unless the server merged in someone else's changes, which the edit doesn't have: then the
   * next write must be refused and merged too.
   */
  settle(sent: Pending, note: Note | null, merged: boolean) {
    if (note && note.id !== sent.id) this.follow(sent.id, note.id);
    const cur = this.entries.get(sent.id);
    if (!cur) return;
    if (cur.seq === sent.seq) {
      this.entries.delete(sent.id);
      this.persist();
    } else if (cur.op === "save" && sent.op === "save" && note) {
      if (note.id !== sent.id) this.entries.delete(sent.id);
      const { tried: _, ...rest } = cur;
      const base = merged ? { ...sent.fields, updated_at: STALE } : baseOf(note);
      // Typed on top of `sent`, it moves nothing: the note's page, gone or changed since, is its own.
      const stays = cur.fields.parent_id === sent.fields.parent_id;
      const page = stays && { parent_id: note.parent_id };
      this.set({
        ...rest,
        fields: { ...cur.fields, ...page },
        id: note.id,
        base: { ...base, ...page },
      });
    } else if (cur.op === "delete" && note && (cur.tried || note.id !== sent.id)) {
      // Answered: the note to delete is known, whatever it says by then.
      this.entries.delete(sent.id);
      this.set({ op: "delete", id: note.id, seq: cur.seq });
    }
  }

  /**
   * The page queued as `from` was saved as `to`: what is waiting to go under it goes with it. A note
   * already under `from` on the server stays there.
   */
  private follow(from: string, to: string) {
    for (const p of this.snapshot)
      if (p.op === "save" && p.fields.parent_id === from && p.base?.parent_id !== from)
        this.set({ ...p, fields: { ...p.fields, parent_id: to } });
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
