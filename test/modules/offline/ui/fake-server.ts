import { ApiError, Offline } from "@/app/ui/helpers/api";
import type { Fields } from "@/modules/offline/ui/helpers/outbox";
// What the PWA's sync logic talks to in tests: an in-memory server with the API's write rules, and
// a localStorage stand-in.
import type { Note, NoteInput } from "@/shared/domain/domain";

export const fields = (patch: Partial<Fields> = {}): Fields => ({
  title: "",
  body: "",
  tags: [],
  ...patch,
});

/** A note as the server answers it, for a test that needs a whole one. */
export const serverNote = (patch: Partial<Note> = {}): Note => ({
  id: "x",
  title: "Title",
  body: "",
  tags: [],
  author: "human",
  client: null,
  caller: null,
  model: null,
  created_at: "2026-09-25T12:00:00.000Z",
  updated_at: "2026-09-25T12:00:00.000Z",
  progress: { done: 0, total: 0 },
  parent_id: null,
  subpages: 0,
  space_id: null,
  ...patch,
});

/** An in-memory server with the API's write rules: versions, If-Match, soft-delete, 404 and 409. */
export function fakeServer() {
  const notes = new Map<string, Note>();
  const trash = new Map<string, Note>();
  const forbiddenRestore = new Set<string>();
  const forbiddenParents = new Set<string>();
  let clock = 0;
  const state = {
    offline: false,
    /** The next create gets through and its answer doesn't. */
    losesAnswer: false,
    /** The next write of any kind gets through and its answer doesn't. */
    losesNext: false,
    calls: [] as string[],
  };
  const stamp = () => new Date(Date.UTC(2026, 8, 29, 12, 0, 0, ++clock)).toISOString();
  const guard = (call: string) => {
    if (state.offline) throw new Offline();
    state.calls.push(call);
  };
  const missing = () => new ApiError(404, "noteNotFound", "Note not found");
  const checkParent = (parent: string | null | undefined) => {
    if (parent && forbiddenParents.has(parent)) throw new ApiError(403, "forbidden", "Forbidden");
    if (parent && !notes.has(parent)) throw new ApiError(400, "invalidParent", "No such parent");
  };
  const server = {
    state,
    notes,
    trash,
    /** Permanently removes a note (live or trashed) so restore answers 404. */
    purge(id: string) {
      notes.delete(id);
      trash.delete(id);
    },
    /** Makes restoring `id` answer 403 (e.g. share revoked or non-owner). */
    forbidRestore(id: string) {
      forbiddenRestore.add(id);
    },
    /** Makes creating a note under `parentId` answer 403 (inaccessible shared Space). */
    forbidParent(parentId: string) {
      forbiddenParents.add(parentId);
    },
    /** A write made elsewhere (an agent, another device). */
    edit(id: string, patch: Partial<Fields> & { author?: string }) {
      notes.set(id, { ...notes.get(id)!, ...patch, updated_at: stamp() });
    },
    /** What each write sent, in order, for a test to check what went over the wire. */
    sent: [] as NoteInput[],
    /** Each write that succeeded, in order, as `create <id> <body>`, `update …`, `restore …` or `delete <id>`. */
    writes: [] as string[],
    remote: {
      create: async (input: NoteInput) => {
        guard("create");
        server.sent.push(input);
        checkParent(input.parent_id);
        const id = input.id!;
        if (notes.has(id) || trash.has(id)) throw new ApiError(409, "noteExists", "exists");
        const now = stamp();
        const note: Note = {
          ...fields(),
          ...input,
          id,
          author: "human",
          client: null,
          caller: null,
          model: null,
          created_at: now,
          updated_at: now,
          progress: { done: 0, total: 0 },
          parent_id: input.parent_id ?? null,
          subpages: 0,
          space_id: null,
        };
        notes.set(id, note);
        server.writes.push(`create ${id} ${note.body}`);
        if (state.losesAnswer) {
          state.losesAnswer = false;
          throw new Offline();
        }
        return note;
      },
      update: async (id: string, patch: NoteInput, ifMatch?: string) => {
        guard("update");
        server.sent.push(patch);
        const cur = notes.get(id);
        if (!cur) throw missing();
        checkParent(patch.parent_id);
        if (ifMatch && ifMatch !== cur.updated_at)
          throw new ApiError(412, "noteChanged", "changed");
        // As the real one: an edit that changes nothing keeps the version.
        const asked = { ...cur, ...patch } as Note;
        const next = Bun.deepEquals(asked, cur) ? cur : { ...asked, updated_at: stamp() };
        notes.set(id, next);
        server.writes.push(`update ${id} ${next.body}`);
        return next;
      },
      get: async (id: string) => {
        guard("get");
        const cur = notes.get(id);
        if (!cur) throw missing();
        return cur;
      },
      delete: async (id: string, ifMatch?: string) => {
        guard("delete");
        const cur = notes.get(id);
        if (!cur) throw missing();
        if (ifMatch && ifMatch !== cur.updated_at)
          throw new ApiError(412, "noteChanged", "changed");
        notes.delete(id);
        trash.set(id, cur);
        server.writes.push(`delete ${id}`);
      },
      restore: async (id: string) => {
        guard("restore");
        if (forbiddenRestore.has(id)) throw new ApiError(403, "forbidden", "Forbidden");
        const cur = trash.get(id);
        if (!cur) throw missing();
        trash.delete(id);
        // Back as it was, its version too.
        notes.set(id, cur);
        server.writes.push(`restore ${id}`);
        return cur;
      },
    },
  };
  const { remote } = server;
  const answered =
    <A extends unknown[], R>(write: (...args: A) => Promise<R>) =>
    async (...args: A) => {
      const answer = await write(...args);
      if (!state.losesNext) return answer;
      state.losesNext = false;
      throw new Offline();
    };
  remote.create = answered(remote.create);
  remote.update = answered(remote.update);
  remote.delete = answered(remote.delete);
  remote.restore = answered(remote.restore);
  return server;
}

export function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    key: (n: number) => [...data.keys()][n] ?? null,
    get length() {
      return data.size;
    },
  };
}
