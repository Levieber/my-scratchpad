import {
  ApiError,
  explain,
  isApiError,
  isRefusal,
  Offline,
  TimedOut,
  Unauthorized,
  type Note,
  type NoteInput,
} from "@/app/ui/helpers/api";
import { mergeFields, type TitleConflict } from "@/modules/editor/ui/helpers/merge-fields";
import type { Fields, Outbox, Pending } from "@/modules/offline/ui/helpers/outbox";
// Sending the outbox (outbox.ts): in order, merging with whatever changed on the server since an
// edit started. Kept apart from React so it can be tested directly.
import { newId } from "@/shared/domain/ids";
import { logError } from "@/shared/ui/helpers/error-log";
import { t } from "@/shared/ui/helpers/lang";

export { mergeFields, type TitleConflict };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The subset of `api` that syncing uses; tests pass a fake. */
export type Remote = {
  create(input: NoteInput): Promise<Note>;
  update(id: string, patch: NoteInput, ifMatch?: string): Promise<Note>;
  get(id: string): Promise<Note>;
  delete(id: string): Promise<void>;
  restore(id: string): Promise<Note>;
};

export type Outcome = {
  sent: Pending;
  /** The note as the server now has it; null after a delete, or a new note left empty. */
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

const unrecoverableRestore = (e: unknown) =>
  isApiError(e, "noteNotFound") || (isRefusal(e) && (e.status === 404 || e.status === 403));

/** A create; under a deleted or forbidden page, at the top rather than not at all. */
async function create(remote: Remote, input: NoteInput) {
  try {
    return await remote.create(input);
  } catch (e) {
    const inaccessibleParent =
      isApiError(e, "invalidParent") ||
      (Boolean(input.parent_id) && isRefusal(e) && e.status === 403);
    if (!inaccessibleParent) throw e;
    const { parent_id: _, ...top } = input;
    return remote.create(top);
  }
}

async function push(entry: Pending, remote: Remote, makeId: () => string): Promise<Outcome> {
  const done = (
    note: Note | null,
    merged = false,
    conflict = false,
    titleConflict: TitleConflict | null = null,
  ): Outcome => ({ sent: entry, note, merged, conflict, titleConflict });

  if (entry.op === "delete") {
    await remote.delete(entry.id).catch((e) => {
      if (!isApiError(e, "noteNotFound")) throw e;
    });
    return done(null);
  }

  const { id, fields, base } = entry;
  if (!base) {
    // Started and cleared again before the server saw it: nothing to create.
    if (!fields.body.trim() && !fields.title.trim()) return done(null);
    try {
      return done(await create(remote, { id, ...fields }));
    } catch (e) {
      if (!isApiError(e, "noteExists")) throw e;
      try {
        // An earlier attempt got through but its answer was lost; this edit is newer.
        return done(await remote.update(id, fields));
      } catch (updateErr) {
        if (!isApiError(updateErr, "noteNotFound")) throw updateErr;
        // The id is held by a trashed row: restore it, or create a fresh copy if restore fails.
        try {
          await remote.restore(id);
          return done(await remote.update(id, fields));
        } catch (restoreErr) {
          if (!unrecoverableRestore(restoreErr)) throw restoreErr;
          return done(await create(remote, { id: makeId(), ...fields }));
        }
      }
    }
  }

  let write = fields;
  let version = base.updated_at;
  let merged = false;
  let conflict = false;
  let titleConflict: TitleConflict | null = null;
  let restoredOnce = false;
  // Each retry follows a write that landed between our read and our write; three in a row means
  // the note is busy, and the next sync tries again.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return done(
        await remote.update(id, moved(write, base), version),
        merged,
        conflict,
        titleConflict,
      );
    } catch (e) {
      // Soft-deleted elsewhere while edited here: restore first to keep id, backlinks and history,
      // and fall back to a fresh copy only when restore is impossible (purged / share revoked).
      if (isApiError(e, "noteNotFound")) {
        let restored: Note;
        try {
          restored = await remote.restore(id);
        } catch (restoreErr) {
          if (!unrecoverableRestore(restoreErr)) throw restoreErr;
          return done(await create(remote, { id: makeId(), ...fields }));
        }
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
      if (!isApiError(e, "noteChanged")) throw e;
      const theirs = await remote.get(id);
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
  | { status: "offline" }
  | { status: "unauthorized" }
  | { status: "error"; message: string };

/** Sends the outbox in order, one run at a time; a run asked for during one follows it. */
export class Syncer {
  private running: Promise<SyncResult> | null = null;
  private again = false;
  private listeners = new Set<(o: Outcome) => void>();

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
    /** Pages made here that the server doesn't have yet. */
    const missing = new Set<string>();
    for (const entry of this.outbox.all()) {
      const made = entry.op === "save" && !entry.base;
      // Sent before its page it would lose its place: it waits for the page.
      if (entry.op === "save" && entry.fields.parent_id && missing.has(entry.fields.parent_id)) {
        if (made) missing.add(entry.id);
        continue;
      }
      try {
        const outcome = await push(entry, this.remote, this.makeId);
        this.outbox.settle(entry, outcome.note, outcome.merged);
        this.listeners.forEach((fn) => fn(outcome));
      } catch (e) {
        // A save that got no answer waits for the next run, as one made offline does.
        if (e instanceof Offline || e instanceof TimedOut) return { status: "offline" };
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
