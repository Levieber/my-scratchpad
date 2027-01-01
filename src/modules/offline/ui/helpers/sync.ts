import {
  ApiError,
  explain,
  isApiError,
  Offline,
  TimedOut,
  Unauthorized,
  type Note,
  type NoteInput,
} from "@/app/ui/helpers/api";
import { mergeFields, type TitleConflict } from "@/modules/editor/ui/helpers/merge-fields";
import { remove } from "@/modules/offline/ui/helpers/delete-note";
import {
  copy,
  create,
  madeBefore,
  type Remote,
  restore,
} from "@/modules/offline/ui/helpers/new-note";
import {
  baseOf,
  contentKey,
  type Fields,
  fieldsOf,
  type Outbox,
  type Pending,
} from "@/modules/offline/ui/helpers/outbox";
// Sending the outbox (outbox.ts): in order, merging with whatever changed on the server since an
// edit started. Kept apart from React so it can be tested directly.
import { pagesFirst } from "@/modules/offline/ui/helpers/send-order";
import { newId } from "@/shared/domain/ids";
import { logError } from "@/shared/ui/helpers/error-log";
import { t } from "@/shared/ui/helpers/lang";

export { mergeFields, type TitleConflict };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export type Outcome = {
  sent: Pending;
  /**
   * The note as the server now has it; null after a delete, or a new note left empty. After a
   * delete it is a note left alone, as someone changed it since it was seen.
   */
  note: Note | null;
  merged: boolean;
  /** The merge found edits to the same lines on both sides and kept both between markers. */
  conflict: boolean;
  /** Set when both sides renamed the note concurrently; `mine` stays as the live title. */
  titleConflict?: TitleConflict | null;
};

/**
 * An edit as sent: its parent only when the edit moved the note. Every edit carries where the
 * note was, and sending that back would refuse an edit to a note whose page was deleted since.
 */
const moved = ({ parent_id, ...rest }: Fields, base: Fields): NoteInput =>
  parent_id === undefined || same(parent_id, base.parent_id) ? rest : { ...rest, parent_id };

async function push(
  entry: Pending,
  remote: Remote,
  makeId: () => string,
  trying: () => void,
): Promise<Outcome> {
  const done = (
    note: Note | null,
    merged = false,
    conflict = false,
    titleConflict: TitleConflict | null = null,
  ): Outcome => ({ sent: entry, note, merged, conflict, titleConflict });

  if (entry.op === "delete") {
    if (entry.tried && !(await madeBefore(entry, remote))) return done(null);
    return done(await remove(entry, remote));
  }

  const { id, fields } = entry;
  let { base } = entry;
  if (entry.back) {
    // Deleted again during the restore, the note may be made by then.
    if (!base) trying();
    const restored = await restore(id, remote);
    // Nothing was typed: it is back as it was.
    if (restored && base && same(fields, fieldsOf(base))) return done(restored);
  }
  if (!base) {
    // Started and cleared again before the server saw it: nothing to create.
    if (!fields.body.trim() && !fields.title.trim()) return done(null);
    trying();
    try {
      return done(await create(remote, { id, ...fields }));
    } catch (e) {
      if (!isApiError(e, "noteExists")) throw e;
      const made = await madeBefore(entry, remote);
      if (!made) return done(await copy(remote, fields, makeId));
      base = baseOf(made);
    }
  }

  // Its answer can be lost too, and a delete has to know this text for its own.
  trying();
  let write = fields;
  let version = base.updated_at;
  let merged = false;
  let conflict = false;
  let titleConflict: TitleConflict | null = null;
  let restoredOnce = false;
  let stays = false;
  // Each retry follows a write that landed between our read and our write; three in a row means
  // the note is busy, and the next sync tries again.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return done(
        await remote.update(id, moved(write, stays ? write : base), version),
        merged,
        conflict,
        titleConflict,
      );
    } catch (e) {
      // Soft-deleted elsewhere while edited here: restore first to keep id, backlinks and history,
      // and fall back to a fresh copy only when restore is impossible (purged / share revoked).
      if (isApiError(e, "noteNotFound")) {
        const restored = await restore(id, remote);
        if (!restored) return done(await copy(remote, fields, makeId));
        ({ fields: write, conflict, titleConflict } = mergeFields(base, fields, restored));
        version = restored.updated_at;
        merged =
          restored.body !== base.body ||
          restored.title !== base.title ||
          !same(restored.tags, base.tags);
        if (!restoredOnce) {
          restoredOnce = true;
          attempt--;
        }
        continue;
      }
      // The page is gone, or under this note: what was typed is saved where the note is.
      if (isApiError(e, "invalidParent") && !stays) {
        stays = true;
        attempt--;
        continue;
      }
      if (!isApiError(e, "noteChanged")) throw e;
      const theirs = await remote.get(id);
      // Our own unanswered write already landed: write what was typed since on top of it, without
      // merging our current text against our earlier text.
      if (entry.tried?.includes(contentKey(theirs))) {
        write = fields;
        version = theirs.updated_at;
        merged = false;
        conflict = false;
        titleConflict = null;
        continue;
      }
      ({ fields: write, conflict, titleConflict } = mergeFields(base, fields, theirs));
      version = theirs.updated_at;
      merged = true;
    }
  }
  throw new Error(t.editor.status.keepsChanging);
}

/** Refused for what the entry itself is, so another may still go through. */
const refusedAlone = (e: unknown) => e instanceof ApiError && e.status < 500 && e.status !== 429;

export type SyncResult =
  | { status: "done" }
  /** `landed`: the server took an entry in this run, before one got no answer. */
  | { status: "offline"; landed: boolean }
  | { status: "unauthorized" }
  | { status: "error"; message: string };

/** Sends the outbox in order, one run at a time; a run asked for during one follows it. */
export class Syncer {
  private running: Promise<SyncResult> | null = null;
  private again = false;
  private listeners = new Set<(o: Outcome) => void>();
  /** Whether the server took an entry in this run, in any of its passes. */
  private landed = false;

  constructor(
    private outbox: Outbox,
    private remote: Remote,
    private makeId: () => string = newId,
  ) {}

  /** What the server answered for each entry it accepted, as it does. */
  onSettled(fn: (o: Outcome) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  run(): Promise<SyncResult> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.landed = false;
    this.running = (async () => {
      try {
        let result: SyncResult;
        do {
          this.again = false;
          result = await this.pass();
        } while (this.again && (result.status === "done" || result.status === "error"));
        return result;
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  private async pass(): Promise<SyncResult> {
    let refused: SyncResult | undefined;
    /** Pages made here, or back from the trash, that the server doesn't have yet. */
    const missing = new Set<string>();
    for (const id of pagesFirst(this.outbox.all())) {
      // As it is now: sending its page may have given that another id.
      const entry = this.outbox.get(id);
      if (!entry) continue;
      const made = entry.op === "save" && (!entry.base || entry.back);
      // Sent before its page it would lose its place: it waits for the page.
      if (entry.op === "save" && entry.fields.parent_id && missing.has(entry.fields.parent_id)) {
        if (made) missing.add(entry.id);
        continue;
      }
      try {
        const outcome = await push(entry, this.remote, this.makeId, () =>
          this.outbox.trying(entry),
        );
        this.outbox.settle(entry, outcome.note, outcome.merged);
        this.landed = true;
        this.listeners.forEach((fn) => fn(outcome));
        // What was typed in a note its delete left alone is an edit again.
        if (entry.op === "delete" && this.outbox.get(entry.id)) this.again = true;
      } catch (e) {
        // A save that got no answer waits for the next run, as one made offline does.
        if (e instanceof Offline || e instanceof TimedOut)
          return { status: "offline", landed: this.landed };
        if (e instanceof Unauthorized) return { status: "unauthorized" };
        // Kept for the next run, and the edits after it too when the server is what failed.
        logError(e, "sync", true);
        const failed: SyncResult = { status: "error", message: explain(e) };
        if (!refusedAlone(e)) return failed;
        refused ??= failed;
        if (made) missing.add(entry.id);
      }
    }
    return refused ?? { status: "done" };
  }
}
