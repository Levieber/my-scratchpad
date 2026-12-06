import {
  differs,
  oracleProperty,
  pass,
  violation,
  type Observation,
  type Verdict,
} from "@tanstack/oracles";
import fc from "fast-check";

import { ApiError, Offline, type Note, type NoteInput } from "@/web/lib/api";
import { Outbox, type Base, type Fields } from "@/web/lib/outbox";
import { Syncer, type Remote } from "@/web/lib/sync";

const NOTE_IDS = ["note-a", "note-b", "note-c"] as const;
type NoteId = (typeof NOTE_IDS)[number];

const TITLES: readonly string[] = ["", "T", "temp", "First title", "Updated title", "Renamed"];
const BODY_PARTS: readonly string[] = [
  "",
  "line 1",
  "line 2",
  "a",
  "a\nb",
  "a\nb\nc",
  "one\ntwo",
  "ONE\ntwo",
  "ONE\ntwo!",
  "draft",
];

type ServerSnapshot = {
  body: string;
  title: string;
  tags: string[];
  kind: "note" | "reference";
  parent_id: string | null;
};

type WriteLogEntry = {
  op: "create" | "update" | "delete";
  id: string;
  body?: string;
};

type Harness = {
  remote: Remote;
  notes: Map<string, Note>;
  writes: WriteLogEntry[];
  setOffline: (offline: boolean) => void;
  setServerBody: (id: string, body: string) => void;
  setLostCreateOnce: (id: string) => void;
  hookInflightEdit: (fn: (() => void) | null) => void;
};

function makeHarness(): Harness {
  const notes = new Map<string, Note>();
  const writes: WriteLogEntry[] = [];
  let offline = false;
  let clock = 0;
  let lostCreateFor: string | null = null;
  let onAfterUpdate: (() => void) | null = null;

  const stamp = () => new Date(Date.UTC(2026, 9, 1, 12, 0, 0, ++clock)).toISOString();
  const baseFields = (): Fields => ({ title: "", body: "", tags: [], kind: "note" });

  const remote: Remote = {
    create: async (input: NoteInput) => {
      if (offline) throw new Offline();
      const id = input.id ?? `auto-${++clock}`;
      if (lostCreateFor === id && !notes.has(id)) {
        // Server persists the write, then an earlier client saw the response lost,
        // or reject duplicate if already created on the earlier try.
        lostCreateFor = null;
      }
      if (notes.has(id)) throw new ApiError(409, "noteExists", "exists");
      if (input.parent_id && !notes.has(input.parent_id))
        throw new ApiError(400, "invalidParent", "No such parent");
      const now = stamp();
      const created: Note = {
        ...baseFields(),
        ...input,
        id,
        author: "human",
        created_at: now,
        updated_at: now,
        progress: { done: 0, total: 0 },
        parent_id: input.parent_id ?? null,
        subpages: 0,
      };
      notes.set(id, created);
      writes.push({ op: "create", id, body: created.body });
      return created;
    },
    update: async (id: string, patch: NoteInput, ifMatch?: string) => {
      if (offline) throw new Offline();
      const cur = notes.get(id);
      if (!cur) throw new ApiError(404, "noteNotFound", "Not found");
      if (ifMatch && ifMatch !== cur.updated_at) throw new ApiError(412, "noteChanged", "Changed");
      const next: Note = {
        ...cur,
        ...patch,
        updated_at: stamp(),
        parent_id: patch.parent_id === undefined ? cur.parent_id : patch.parent_id,
      };
      notes.set(id, next);
      writes.push({ op: "update", id, body: next.body });
      if (onAfterUpdate) {
        const hook = onAfterUpdate;
        onAfterUpdate = null;
        hook();
      }
      return next;
    },
    get: async (id: string) => {
      if (offline) throw new Offline();
      const cur = notes.get(id);
      if (!cur) throw new ApiError(404, "noteNotFound", "Not found");
      return cur;
    },
    delete: async (id: string) => {
      if (offline) throw new Offline();
      if (!notes.delete(id)) throw new ApiError(404, "noteNotFound", "Not found");
      writes.push({ op: "delete", id });
    },
  };

  return {
    remote,
    notes,
    writes,
    setOffline: (next) => {
      offline = next;
    },
    setServerBody: (id, body) => {
      const cur = notes.get(id);
      if (cur) notes.set(id, { ...cur, body, updated_at: stamp() });
    },
    setLostCreateOnce: (id) => {
      lostCreateFor = id;
    },
    hookInflightEdit: (fn) => {
      onAfterUpdate = fn;
    },
  };
}

function makeMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    corrupt: (key: string) => {
      data.set(key, "{not-valid-json");
    },
  };
}

function snapshotServer(notes: Map<string, Note>): Record<string, ServerSnapshot> {
  const out: Record<string, ServerSnapshot> = {};
  for (const id of [...notes.keys()].toSorted()) {
    const n = notes.get(id)!;
    out[id] = {
      body: n.body,
      title: n.title,
      tags: [...n.tags],
      kind: n.kind,
      parent_id: n.parent_id,
    };
  }
  return out;
}

const fieldsArb = fc.record({
  title: fc.constantFrom(...TITLES),
  body: fc.constantFrom(...BODY_PARTS),
  tags: fc.subarray(["work", "home", "urgent"]),
  kind: fc.constantFrom<"note" | "reference">("note", "reference"),
});

const noteIdArb = fc.constantFrom<NoteId>(...NOTE_IDS);

// ── Law 1: Every write accepted offline reaches the server once, in order ──────────────────────────

type OrderOp =
  | { type: "setOffline"; offline: boolean }
  | { type: "save"; id: NoteId; body: string; title: string; fresh: boolean }
  | { type: "delete"; id: NoteId }
  | { type: "sync" }
  | { type: "doubleSync" };

const orderOpArb: fc.Arbitrary<OrderOp> = fc.oneof(
  fc.record({ type: fc.constant("setOffline" as const), offline: fc.boolean() }),
  fc.record({
    type: fc.constant("save" as const),
    id: noteIdArb,
    body: fc.constantFrom("one", "two", "three"),
    title: fc.constantFrom("A", "B", ""),
    fresh: fc.boolean(),
  }),
  fc.record({ type: fc.constant("delete" as const), id: noteIdArb }),
  fc.record({ type: fc.constant("sync" as const) }),
  fc.record({ type: fc.constant("doubleSync" as const) }),
);

type OrderHistory = {
  seedIds: readonly NoteId[];
  lostCreateId: NoteId | null;
  ops: readonly OrderOp[];
};

const orderHistoryArb: fc.Arbitrary<OrderHistory> = fc.record({
  seedIds: fc.subarray([...NOTE_IDS]),
  lostCreateId: fc.option(noteIdArb, { nil: null }),
  ops: fc.array(orderOpArb, { minLength: 1, maxLength: 16 }),
});

oracleProperty({
  id: "outbox-order-and-once",
  law: {
    statement:
      "Every non-empty note write accepted offline reaches the server once per flushed batch, in outbox queue order; coalesced edits send one write with the final payload; concurrent sync calls collapse cleanly.",
    authority: "Issue #67 & src/web/lib/outbox.ts + src/web/lib/sync.ts",
    limits:
      "Uses an in-memory remote stub and single-tab storage; does not model HTTP transport errors.",
  },
  owns: ["src/web/lib/outbox.ts"],
  histories: {
    arbitrary: orderHistoryArb,
    runs: 50,
    fixedSeeds: [42],
    bases: 2,
    states: ["coalesced", "deleted", "retried-after-lost-create", "double-sync"],
    constructed: [
      {
        name: "coalesced edits while offline send once",
        enters: ["coalesced"],
        build: () => ({
          seedIds: [],
          lostCreateId: null,
          ops: [
            { type: "setOffline", offline: true },
            { type: "save", id: "note-a", body: "one", title: "", fresh: true },
            { type: "save", id: "note-b", body: "two", title: "", fresh: true },
            { type: "save", id: "note-a", body: "three", title: "A", fresh: true },
            { type: "setOffline", offline: false },
            { type: "sync" },
          ],
        }),
      },
      {
        name: "offline delete reaches server in queue order",
        enters: ["deleted"],
        build: () => ({
          seedIds: ["note-a"],
          lostCreateId: null,
          ops: [
            { type: "setOffline", offline: true },
            { type: "delete", id: "note-a" },
            { type: "setOffline", offline: false },
            { type: "sync" },
          ],
        }),
      },
      {
        name: "lost create response retries as update without duplicate creation",
        enters: ["retried-after-lost-create"],
        build: () => ({
          seedIds: ["note-a"],
          lostCreateId: "note-a",
          ops: [
            { type: "save", id: "note-a", body: "two", title: "A", fresh: true },
            { type: "sync" },
          ],
        }),
      },
      {
        name: "overlapping sync calls coalesce without duplicating writes",
        enters: ["double-sync"],
        build: () => ({
          seedIds: [],
          lostCreateId: null,
          ops: [
            { type: "save", id: "note-a", body: "one", title: "A", fresh: true },
            { type: "doubleSync" },
          ],
        }),
      },
    ],
  },
  model: (history) => {
    const server = new Map<string, { op: "seed" | "write"; body: string; title: string }>();
    for (const id of history.seedIds) server.set(id, { op: "seed", body: `seed-${id}`, title: "" });

    // Independent model of insertion-ordered pending queue and expected writes.
    const queue = new Map<
      string,
      | { op: "save"; body: string; title: string; fresh: boolean; hadBase: boolean }
      | { op: "delete" }
    >();
    const expectedWrites: string[] = [];
    let offline = false;

    const flush = () => {
      if (offline) return;
      for (const id of queue.keys()) {
        const entry = queue.get(id)!;
        if (entry.op === "delete") {
          if (server.delete(id)) expectedWrites.push(`delete:${id}`);
          queue.delete(id);
          continue;
        }
        if (!entry.hadBase) {
          if (!entry.body.trim() && !entry.title.trim()) {
            queue.delete(id);
            continue;
          }
          if (server.has(id)) {
            expectedWrites.push(`update:${id}:${entry.body}`);
          } else {
            expectedWrites.push(`create:${id}:${entry.body}`);
          }
          server.set(id, { op: "write", body: entry.body, title: entry.title });
          queue.delete(id);
        } else {
          if (server.has(id)) {
            expectedWrites.push(`update:${id}:${entry.body}`);
          } else {
            expectedWrites.push(`create:${id}:${entry.body}`);
          }
          server.set(id, { op: "write", body: entry.body, title: entry.title });
          queue.delete(id);
        }
      }
    };

    for (const op of history.ops) {
      if (op.type === "setOffline") {
        offline = op.offline;
      } else if (op.type === "save") {
        const prev = queue.get(op.id);
        const existing = server.get(op.id);
        const keepBase = prev?.op === "save" ? prev.hadBase : !op.fresh && existing !== undefined;
        queue.set(op.id, {
          op: "save",
          body: op.body,
          title: op.title,
          fresh: op.fresh,
          hadBase: keepBase,
        });
      } else if (op.type === "delete") {
        queue.set(op.id, { op: "delete" });
      } else if (op.type === "sync" || op.type === "doubleSync") {
        flush();
      }
    }

    if (offline) {
      offline = false;
    }
    flush();

    return {
      expectedWrites,
      remainingCount: 0,
      serverIds: [...server.keys()].toSorted(),
    };
  },
  driver: async (history, observe) => {
    const harness = makeHarness();
    const storage = makeMemoryStorage();
    const outbox = new Outbox(storage);
    const syncer = new Syncer(outbox, harness.remote);

    for (const id of history.seedIds) {
      await harness.remote.create({ id, body: `seed-${id}`, title: "" });
    }
    // Clear initial seed writes so we observe only outbox-driven writes.
    harness.writes.length = 0;

    let offline = false;
    for (const op of history.ops) {
      if (op.type === "setOffline") {
        offline = op.offline;
        harness.setOffline(offline);
      } else if (op.type === "save") {
        const prev = outbox.get(op.id);
        if (prev?.op === "save") observe("reach", "coalesced");
        const existing = harness.notes.get(op.id);
        const base: Base | null =
          !op.fresh && existing
            ? {
                title: existing.title,
                body: existing.body,
                tags: [...existing.tags],
                kind: existing.kind,
                parent_id: existing.parent_id,
                updated_at: existing.updated_at,
              }
            : null;
        if (op.fresh && existing && history.lostCreateId === op.id) {
          observe("reach", "retried-after-lost-create");
        }
        outbox.save(op.id, { title: op.title, body: op.body, tags: [], kind: "note" }, base);
      } else if (op.type === "delete") {
        observe("reach", "deleted");
        outbox.delete(op.id);
      } else if (op.type === "sync") {
        await syncer.run();
      } else if (op.type === "doubleSync") {
        observe("reach", "double-sync");
        const a = syncer.run();
        const b = syncer.run();
        await Promise.all([a, b]);
      }
    }

    if (offline) {
      harness.setOffline(false);
    }
    await syncer.run();

    observe("result", {
      writes: harness.writes.map((w) =>
        w.op === "delete" ? `delete:${w.id}` : `${w.op}:${w.id}:${w.body ?? ""}`,
      ),
      remainingCount: outbox.all().length,
      serverIds: [...harness.notes.keys()].toSorted(),
    });
  },
  check: (_plan, observations: ReadonlyArray<Observation>, expected): Verdict => {
    const res = observations.findLast((o) => o.checkpoint === "result")?.value;
    return (
      differs("result", "outbox-order-and-once", res, {
        writes: expected.expectedWrites,
        remainingCount: expected.remainingCount,
        serverIds: expected.serverIds,
      }) ?? pass
    );
  },
});

// ── Law 2: A write's final text is what the person last typed ─────────────────────────────────────

type FinalTextHistory = {
  id: NoteId;
  startExists: boolean;
  initial: Fields;
  edits: readonly Fields[];
  nonOverlappingRemoteAppend: boolean;
  inflightEdit: Fields | null;
};

const finalTextHistoryArb: fc.Arbitrary<FinalTextHistory> = fc.record({
  id: noteIdArb,
  startExists: fc.boolean(),
  initial: fieldsArb,
  edits: fc.array(fieldsArb, { minLength: 1, maxLength: 6 }),
  nonOverlappingRemoteAppend: fc.boolean(),
  inflightEdit: fc.option(fieldsArb, { nil: null }),
});

oracleProperty({
  id: "outbox-final-text",
  law: {
    statement:
      "After syncing all queued writes, the server holds what the person last typed (including an edit typed while the previous request was in flight), or merges it without losing either side on non-overlapping remote appends, or discards an empty draft before creation.",
    authority: "Issue #67 & src/web/lib/outbox.ts",
    limits:
      "Checks content convergence across offline batches, in-flight edits, and non-overlapping two-line merges.",
  },
  owns: ["src/web/lib/outbox.ts"],
  histories: {
    arbitrary: finalTextHistoryArb,
    runs: 50,
    fixedSeeds: [42],
    bases: 2,
    states: ["inflight-edit", "empty-draft-dropped", "non-overlapping-merge", "listener-notified"],
    constructed: [
      {
        name: "edit typed while update is in flight still converges to last typed body",
        enters: ["inflight-edit", "listener-notified"],
        build: () => ({
          id: "note-a",
          startExists: true,
          initial: { title: "T", body: "a", tags: [], kind: "note" },
          edits: [{ title: "T", body: "a\nb", tags: [], kind: "note" }],
          nonOverlappingRemoteAppend: false,
          inflightEdit: { title: "T", body: "a\nb\nc", tags: [], kind: "note" },
        }),
      },
      {
        name: "new draft cleared to empty before sync is discarded without server write",
        enters: ["empty-draft-dropped", "listener-notified"],
        build: () => ({
          id: "note-b",
          startExists: false,
          initial: { title: "", body: "", tags: [], kind: "note" },
          edits: [
            { title: "temp", body: "draft", tags: [], kind: "note" },
            { title: "", body: "", tags: [], kind: "note" },
          ],
          nonOverlappingRemoteAppend: false,
          inflightEdit: null,
        }),
      },
      {
        name: "non-overlapping remote edit merges and preserves subsequent in-flight edit",
        enters: ["non-overlapping-merge", "inflight-edit", "listener-notified"],
        build: () => ({
          id: "note-c",
          startExists: true,
          initial: { title: "", body: "one\ntwo", tags: [], kind: "note" },
          edits: [{ title: "", body: "ONE\ntwo", tags: [], kind: "note" }],
          nonOverlappingRemoteAppend: true,
          inflightEdit: { title: "", body: "ONE\ntwo!", tags: [], kind: "note" },
        }),
      },
    ],
  },
  model: (history) => {
    const preSync = history.edits.at(-1)!;
    const preSyncExists =
      history.startExists || Boolean(preSync.body.trim() || preSync.title.trim());
    if (!preSyncExists) return { exists: false as const };
    const last = history.inflightEdit ?? preSync;

    // When nonOverlappingRemoteAppend is enabled on an existing note, the driver seeds a 3-line
    // body ("head\nmid\ntail"), our edits touch only the first line, and the remote appends a 4th.
    const expectedBody =
      history.startExists && history.nonOverlappingRemoteAppend
        ? `${last.body.split("\n")[0] || "head"}\nmid\ntail\nfrom-agent`
        : last.body;
    return {
      exists: true as const,
      title: last.title,
      body: expectedBody,
      tags: [...last.tags],
      kind: last.kind,
    };
  },
  driver: async (history, observe) => {
    const harness = makeHarness();
    const outbox = new Outbox(makeMemoryStorage());
    const syncer = new Syncer(outbox, harness.remote);

    let notifications = 0;
    const unsub = outbox.subscribe(() => {
      notifications++;
    });

    const normalizeHead = (f: Fields): Fields =>
      history.startExists && history.nonOverlappingRemoteAppend
        ? { ...f, body: `${f.body.split("\n")[0] || "head"}\nmid\ntail` }
        : f;

    let base: Base | null = null;
    if (history.startExists) {
      const seedFields = history.nonOverlappingRemoteAppend
        ? { ...history.initial, body: "head\nmid\ntail" }
        : history.initial;
      const seeded = await harness.remote.create({ id: history.id, ...seedFields });
      base = {
        title: seeded.title,
        body: seeded.body,
        tags: [...seeded.tags],
        kind: seeded.kind,
        updated_at: seeded.updated_at,
      };
    }

    harness.setOffline(true);
    for (const edit of history.edits) {
      outbox.save(history.id, normalizeHead(edit), base);
    }

    const lastBeforeSync = history.edits.at(-1)!;
    if (!history.startExists && !lastBeforeSync.body.trim() && !lastBeforeSync.title.trim()) {
      observe("reach", "empty-draft-dropped");
    }

    if (history.startExists && history.nonOverlappingRemoteAppend) {
      harness.setServerBody(history.id, "head\nmid\ntail\nfrom-agent");
      observe("reach", "non-overlapping-merge");
    }

    if (history.startExists && history.inflightEdit !== null) {
      const nextEdit = normalizeHead(history.inflightEdit);
      harness.hookInflightEdit(() => {
        outbox.save(history.id, nextEdit, null);
      });
      observe("reach", "inflight-edit");
    }

    harness.setOffline(false);
    await syncer.run();
    if (!history.startExists && history.inflightEdit !== null && harness.notes.has(history.id)) {
      const created = harness.notes.get(history.id)!;
      outbox.save(history.id, history.inflightEdit, {
        title: created.title,
        body: created.body,
        tags: [...created.tags],
        kind: created.kind,
        updated_at: created.updated_at,
      });
      await syncer.run();
    } else if (history.startExists && history.inflightEdit !== null) {
      await syncer.run();
    }

    unsub();
    if (notifications > 0) observe("reach", "listener-notified");

    const finalNote = harness.notes.get(history.id);
    const synced = finalNote
      ? {
          exists: true as const,
          title: finalNote.title,
          body: finalNote.body,
          tags: [...finalNote.tags],
          kind: finalNote.kind,
        }
      : { exists: false as const };
    observe("final", { synced, remaining: outbox.all().length, notified: notifications > 0 });
  },
  check: (_plan, observations: ReadonlyArray<Observation>, expected): Verdict => {
    const obs = observations.findLast((o) => o.checkpoint === "final")?.value as
      | { synced: unknown; remaining: number; notified: boolean }
      | undefined;
    if (!obs) return violation("final", "missing final observation", "outbox-final-text");
    if (!obs.notified) {
      return violation("final", "expected subscribe listener notification", "outbox-final-text");
    }
    if (obs.remaining !== 0) {
      return differs(
        "final",
        "outbox-final-text",
        obs.remaining,
        0,
        "outbox still has pending items",
      )!;
    }
    return differs("final", "outbox-final-text", obs.synced, expected) ?? pass;
  },
});

// ── Law 3: Nothing is lost when the tab closes with writes pending ────────────────────────────────

type TabOp =
  | { type: "save"; id: NoteId; body: string }
  | { type: "delete"; id: NoteId }
  | { type: "reload" }
  | { type: "syncOnline" }
  | { type: "syncOffline" };

const tabOpArb: fc.Arbitrary<TabOp> = fc.oneof(
  fc.record({
    type: fc.constant("save" as const),
    id: noteIdArb,
    body: fc.constantFrom("x", "y", "z"),
  }),
  fc.record({ type: fc.constant("delete" as const), id: noteIdArb }),
  fc.record({ type: fc.constant("reload" as const) }),
  fc.record({ type: fc.constant("syncOnline" as const) }),
  fc.record({ type: fc.constant("syncOffline" as const) }),
);

type TabHistory = {
  seedIds: readonly NoteId[];
  corruptBeforeLoad: boolean;
  ops: readonly TabOp[];
};

const tabHistoryArb: fc.Arbitrary<TabHistory> = fc.record({
  seedIds: fc.subarray([...NOTE_IDS]),
  corruptBeforeLoad: fc.boolean(),
  ops: fc.array(tabOpArb, { minLength: 1, maxLength: 14 }),
});

oracleProperty({
  id: "outbox-tab-close-persistence",
  law: {
    statement:
      "Pending saves and deletes survive closing and reopening the tab (recreating Outbox from storage), preserve sequence monotonicity across reloads, and converge once back online; corrupt storage starts empty without crashing.",
    authority: "Issue #67 & src/web/lib/outbox.ts",
    limits: "Simulates localStorage with an in-memory map.",
  },
  owns: ["src/web/lib/outbox.ts"],
  histories: {
    arbitrary: tabHistoryArb,
    runs: 50,
    fixedSeeds: [42],
    bases: 2,
    states: ["reloaded-pending", "post-reload-edit", "corrupt-storage"],
    constructed: [
      {
        name: "pending writes survive tab close and replay cleanly after reopen",
        enters: ["reloaded-pending", "post-reload-edit"],
        build: () => ({
          seedIds: ["note-a"],
          corruptBeforeLoad: false,
          ops: [
            { type: "save", id: "note-a", body: "x" },
            { type: "save", id: "note-b", body: "y" },
            { type: "reload" },
            { type: "save", id: "note-b", body: "z" },
            { type: "syncOnline" },
          ],
        }),
      },
      {
        name: "corrupt localStorage payload starts cleanly as empty outbox",
        enters: ["corrupt-storage"],
        build: () => ({
          seedIds: [],
          corruptBeforeLoad: true,
          ops: [{ type: "save", id: "note-a", body: "x" }, { type: "syncOnline" }],
        }),
      },
    ],
  },
  model: (history) => {
    const server = new Map<string, ServerSnapshot>();
    for (const id of history.seedIds) {
      server.set(id, { body: `init-${id}`, title: "", tags: [], kind: "note", parent_id: null });
    }
    const queue = new Map<string, { op: "save"; body: string } | { op: "delete" }>();

    const flush = () => {
      for (const id of queue.keys()) {
        const entry = queue.get(id)!;
        if (entry.op === "delete") server.delete(id);
        else
          server.set(id, { body: entry.body, title: "", tags: [], kind: "note", parent_id: null });
        queue.delete(id);
      }
    };

    for (const op of history.ops) {
      if (op.type === "save") queue.set(op.id, { op: "save", body: op.body });
      else if (op.type === "delete") queue.set(op.id, { op: "delete" });
      else if (op.type === "syncOnline") flush();
    }
    flush();

    const expected: Record<string, ServerSnapshot> = {};
    for (const id of [...server.keys()].toSorted()) expected[id] = server.get(id)!;
    return { server: expected, pendingIds: [] as string[] };
  },
  driver: async (history, observe) => {
    const harness = makeHarness();
    const storage = makeMemoryStorage();
    for (const id of history.seedIds) {
      await harness.remote.create({ id, body: `init-${id}`, title: "" });
    }
    if (history.corruptBeforeLoad) {
      storage.corrupt("pad-outbox");
      observe("reach", "corrupt-storage");
    }

    let outbox = new Outbox(storage);
    let syncer = new Syncer(outbox, harness.remote);
    let reloaded = false;

    for (const op of history.ops) {
      if (op.type === "save") {
        if (reloaded) observe("reach", "post-reload-edit");
        const existing = harness.notes.get(op.id);
        outbox.save(
          op.id,
          { title: "", body: op.body, tags: [], kind: "note" },
          existing
            ? {
                title: existing.title,
                body: existing.body,
                tags: [...existing.tags],
                kind: existing.kind,
                updated_at: existing.updated_at,
              }
            : null,
        );
      } else if (op.type === "delete") {
        if (reloaded) observe("reach", "post-reload-edit");
        outbox.delete(op.id);
      } else if (op.type === "reload") {
        const countBefore = outbox.all().length;
        // Tab closes and reopens: drop in-memory Outbox & Syncer and construct fresh from storage.
        outbox = new Outbox(storage);
        syncer = new Syncer(outbox, harness.remote);
        if (countBefore > 0 && outbox.all().length === countBefore) {
          observe("reach", "reloaded-pending");
        }
        reloaded = true;
      } else if (op.type === "syncOffline") {
        harness.setOffline(true);
        await syncer.run();
      } else if (op.type === "syncOnline") {
        harness.setOffline(false);
        await syncer.run();
      }
    }

    harness.setOffline(false);
    await syncer.run();
    observe("final", {
      server: snapshotServer(harness.notes),
      pendingIds: outbox.all().map((p) => p.id),
    });
  },
  check: (_plan, observations: ReadonlyArray<Observation>, expected): Verdict => {
    const actual = observations.findLast((o) => o.checkpoint === "final")?.value;
    return differs("final", "outbox-tab-close-persistence", actual, expected) ?? pass;
  },
});
