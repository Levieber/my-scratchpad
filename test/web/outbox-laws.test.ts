// The outbox's promises (#67, #79) as laws: generated histories of edits, deletes, dropped
// connections, agents' writes and closed tabs, run through Outbox and Syncer, and checked against
// models below that know nothing of how either works.
import { law } from "@test/laws";
import { fakeServer, fields, memoryStorage } from "@test/web/fake-server";
import * as fc from "fast-check";

import type { Note } from "@/shared/domain";
import { isApiError } from "@/web/lib/api";
import { baseOf, Outbox, type Pending } from "@/web/lib/outbox";
import { Syncer } from "@/web/lib/sync";

const IDS = ["note-a", "note-b", "note-c"] as const;
type Id = (typeof IDS)[number];
const id = fc.constantFrom(...IDS);

/** A fake server whose successful writes are logged, in order, as `op id [body]`. */
function server(reach: (s: "lost-create" | "delete-missing") => void = () => {}) {
  const s = fakeServer();
  const writes: string[] = [];
  const { create, update, delete: remove } = s.remote;
  s.remote.create = async (input) => {
    try {
      const note = await create(input);
      writes.push(`create ${note.id} ${note.body}`);
      return note;
    } catch (e) {
      if (isApiError(e, "noteExists")) reach("lost-create");
      throw e;
    }
  };
  s.remote.update = async (noteId, patch, ifMatch) => {
    const note = await update(noteId, patch, ifMatch);
    writes.push(`update ${noteId} ${note.body}`);
    return note;
  };
  s.remote.delete = async (noteId) => {
    try {
      await remove(noteId);
      writes.push(`delete ${noteId}`);
    } catch (e) {
      if (isApiError(e, "noteNotFound")) reach("delete-missing");
      throw e;
    }
  };
  return { ...s, writes };
}

const byId = <T>(entries: Iterable<[string, T]>) =>
  Object.fromEntries([...entries].toSorted(([a], [b]) => a.localeCompare(b)));
const bodies = (notes: Map<string, Note>) => byId([...notes].map(([k, n]) => [k, n.body]));

// ── Every write accepted offline reaches the server once, in order ──────────────────────────────

type Write =
  | { type: "offline" }
  | { type: "online" }
  | { type: "sync" }
  /** `fresh`: the editor has no server version to start from (a note made here). */
  | { type: "save"; id: Id; body: string; fresh: boolean }
  | { type: "delete"; id: Id };

const write: fc.Arbitrary<Write> = fc.oneof(
  fc.constantFrom<Write>({ type: "offline" }, { type: "online" }, { type: "sync" }),
  fc.record({
    type: fc.constant("save" as const),
    id,
    body: fc.constantFrom("", "one", "two", "three\nfour"),
    fresh: fc.boolean(),
  }),
  fc.record({ type: fc.constant("delete" as const), id }),
);

law("outbox: every write accepted offline reaches the server once, in order", {
  statement:
    "Each note's last queued write reaches the server exactly once, notes in the order they were first queued since the last send; a new note left empty is never created, a delete of a missing note is not an error, and a create whose answer was lost is not made twice.",
  authority: "#67, #79; src/web/lib/outbox.ts and sync.ts",
  limits:
    "One tab, no writes from elsewhere (the next law has those), the in-memory server of test/web/fake-server.ts.",
  histories: fc.record({
    seeded: fc.subarray([...IDS]),
    ops: fc.array(write, { maxLength: 20 }),
  }),
  states: ["coalesced", "queued-offline", "dropped-empty", "lost-create", "delete-missing"],
  constructed: [
    {
      name: "edits made offline to one note are sent once, with the last",
      enters: ["coalesced", "queued-offline"],
      history: {
        seeded: [],
        ops: [
          { type: "offline" },
          { type: "save", id: "note-a", body: "one", fresh: true },
          { type: "save", id: "note-b", body: "two", fresh: true },
          { type: "save", id: "note-a", body: "three\nfour", fresh: true },
          { type: "sync" },
        ],
      },
    },
    {
      name: "a new note cleared before it synced is never created",
      enters: ["dropped-empty"],
      history: { seeded: [], ops: [{ type: "save", id: "note-a", body: "", fresh: true }] },
    },
    {
      name: "a create whose answer was lost becomes an update",
      enters: ["lost-create"],
      history: {
        seeded: ["note-a"],
        ops: [{ type: "save", id: "note-a", body: "two", fresh: true }],
      },
    },
    {
      name: "a delete of a note the server doesn't have",
      enters: ["delete-missing"],
      history: { seeded: [], ops: [{ type: "delete", id: "note-c" }] },
    },
  ],
  model: ({ seeded, ops }) => {
    const notes = new Map<string, string>(seeded.map((k) => [k, `seed ${k}`]));
    // What waits, in the order each note was first queued; a later write replaces it in place.
    let queue: { id: Id; body: string | null; hadBase: boolean }[] = [];
    const writes: string[] = [];
    let online = true;
    const send = () => {
      for (const w of queue) {
        if (w.body === null) {
          if (notes.delete(w.id)) writes.push(`delete ${w.id}`);
        } else if (w.hadBase || w.body.trim()) {
          writes.push(`${notes.has(w.id) ? "update" : "create"} ${w.id} ${w.body}`);
          notes.set(w.id, w.body);
        }
      }
      queue = [];
    };
    for (const op of ops) {
      if (op.type === "offline" || op.type === "online") online = op.type === "online";
      else if (op.type === "sync") {
        if (online) send();
      } else {
        const waiting = queue.find((w) => w.id === op.id);
        const body = op.type === "save" ? op.body : null;
        const hadBase =
          waiting && waiting.body !== null
            ? waiting.hadBase
            : op.type === "save" && !op.fresh && notes.has(op.id);
        if (waiting) Object.assign(waiting, { body, hadBase });
        else queue.push({ id: op.id, body, hadBase });
      }
    }
    send();
    return { writes, notes: byId(notes), pending: 0 };
  },
  run: async ({ seeded, ops }, reach) => {
    const s = server(reach);
    for (const k of seeded) await s.remote.create({ id: k, body: `seed ${k}` });
    s.writes.length = 0;
    const outbox = new Outbox(memoryStorage());
    const syncer = new Syncer(outbox, s.remote);
    syncer.onSettled((o) => o.sent.op === "save" && !o.note && reach("dropped-empty"));
    for (const op of ops) {
      if (op.type === "offline" || op.type === "online") s.state.offline = op.type === "offline";
      else if (op.type === "sync") {
        const result = await syncer.run();
        if (result.status === "offline" && outbox.all().length) reach("queued-offline");
      } else {
        if (outbox.get(op.id)) reach("coalesced");
        const note = s.notes.get(op.id);
        if (op.type === "delete") outbox.delete(op.id);
        else outbox.save(op.id, fields({ body: op.body }), !op.fresh && note ? baseOf(note) : null);
      }
    }
    s.state.offline = false;
    await syncer.run();
    return { writes: s.writes, notes: bodies(s.notes), pending: outbox.all().length };
  },
});

// ── A write's final text is what the person last typed ──────────────────────────────────────────

type Typing =
  | { type: "offline" }
  | { type: "online" }
  | { type: "sync" }
  /** The person rewrites the note's first line. */
  | { type: "type"; text: string }
  /** The person types while the next write is on its way to the server. */
  | { type: "type-while-sending"; text: string }
  /** An agent appends a line, on the server. */
  | { type: "append"; text: string };

const text = fc.constantFrom("draft", "plan", "done", "build log");

law("outbox: a write's final text is what the person last typed", {
  statement:
    "Once everything is sent, the note's first line is what the person last typed and every line an agent appended meanwhile is kept, in order, without a conflict.",
  authority: "#67, #79; src/web/lib/outbox.ts settle() and sync.ts mergeFields",
  limits:
    "One note whose first line only the person edits and whose end only agents append to, past a line neither touches (edits to the same lines conflict by design: test/web/sync.test.ts). The editor shows the server's note whenever nothing of it is waiting and it is online.",
  histories: fc.array<Typing>(
    fc.oneof(
      fc.constantFrom<Typing>({ type: "offline" }, { type: "online" }, { type: "sync" }),
      fc.record({ type: fc.constantFrom("type" as const, "type-while-sending" as const), text }),
      fc.record({ type: fc.constant("append" as const), text: fc.constantFrom("a", "b", "c") }),
    ),
    { maxLength: 20 },
  ),
  states: ["queued-offline", "merged", "typed-while-sending", "merged-then-typed"],
  constructed: [
    {
      name: "an edit made offline merges with an agent's append",
      enters: ["queued-offline", "merged"],
      history: [
        { type: "offline" },
        { type: "type", text: "build log" },
        { type: "append", text: "a" },
        { type: "sync" },
        { type: "online" },
      ],
    },
    {
      name: "typing on while a write is out",
      enters: ["typed-while-sending"],
      history: [
        { type: "type", text: "draft" },
        { type: "type-while-sending", text: "plan" },
        { type: "sync" },
      ],
    },
    {
      name: "typing on while a merged write is out",
      enters: ["merged", "merged-then-typed"],
      history: [
        { type: "offline" },
        { type: "type", text: "draft" },
        { type: "append", text: "a" },
        { type: "type-while-sending", text: "done" },
        { type: "online" },
        { type: "sync" },
        { type: "append", text: "b" },
        { type: "sync" },
      ],
    },
  ],
  model: (ops) => {
    let first = "start";
    const appended: string[] = [];
    let waiting = false;
    let typedOnTheWay: string | null = null;
    let online = true;
    const send = () => {
      if (!online || !waiting) return;
      // The write on its way picks up what was typed during it; that waits for the next send.
      waiting = typedOnTheWay !== null;
      if (typedOnTheWay !== null) first = typedOnTheWay;
      typedOnTheWay = null;
    };
    for (const op of ops) {
      if (op.type === "offline" || op.type === "online") online = op.type === "online";
      else if (op.type === "sync") send();
      else if (op.type === "type") {
        first = op.text;
        waiting = true;
      } else if (op.type === "type-while-sending") typedOnTheWay = op.text;
      else appended.push(op.text);
    }
    online = true;
    // What was typed on the way goes with the second send at the latest.
    send();
    send();
    return {
      body: [`# ${first}`, "- step 1", ...appended.map((a) => `- agent ${a}`)].join("\n"),
      conflict: false,
      pending: 0,
    };
  },
  run: async (ops, reach) => {
    const s = server();
    const ID = "the-note";
    let known = await s.remote.create({ id: ID, body: "# start\n- step 1" });
    let view = known.body;
    const outbox = new Outbox(memoryStorage());
    const syncer = new Syncer(outbox, s.remote);
    let conflict = false;
    syncer.onSettled((o) => {
      conflict ||= o.conflict;
      if (o.merged) reach("merged");
      if (o.merged && outbox.get(ID)) reach("merged-then-typed");
    });
    // Nothing of the note waits and the tab is online: the editor shows the server's note.
    const idle = () => !outbox.get(ID) && !s.state.offline;
    const refresh = () => {
      known = s.notes.get(ID)!;
      view = known.body;
    };
    const type = (line: string) => {
      if (idle()) refresh();
      view = [`# ${line}`, ...view.split("\n").slice(1)].join("\n");
      outbox.save(ID, fields({ body: view }), baseOf(known));
    };
    let onTheWay: string | null = null;
    const { update } = s.remote;
    s.remote.update = async (...args) => {
      const note = await update(...args);
      if (onTheWay !== null) {
        reach("typed-while-sending");
        type(onTheWay);
        onTheWay = null;
      }
      return note;
    };
    const sync = async () => {
      const result = await syncer.run();
      if (result.status === "offline" && outbox.all().length) reach("queued-offline");
      if (idle()) refresh();
    };
    for (const op of ops) {
      if (op.type === "offline" || op.type === "online") s.state.offline = op.type === "offline";
      else if (op.type === "sync") await sync();
      else if (op.type === "type") type(op.text);
      else if (op.type === "type-while-sending") onTheWay = op.text;
      else s.edit(ID, { body: `${s.notes.get(ID)!.body}\n- agent ${op.text}` });
    }
    s.state.offline = false;
    for (let i = 0; i < 5 && outbox.all().length; i++) await sync();
    return { body: s.notes.get(ID)!.body, conflict, pending: outbox.all().length };
  },
});

// ── Nothing is lost when the tab closes with writes pending ─────────────────────────────────────

type Session =
  | { type: "save"; id: Id; body: string }
  | { type: "delete"; id: Id }
  /** The tab closes and opens again: a new Outbox on the same storage. */
  | { type: "reopen" }
  /** The same, after the stored outbox was mangled. */
  | { type: "reopen-corrupt" }
  | { type: "sync" };

type Waiting = { op: Pending["op"]; id: string; seq: number; body?: string };

law("outbox: nothing is lost when the tab closes with writes pending", {
  statement:
    "A reopened tab finds every write that was waiting, as it was and in the same order, and numbers new writes after them; a mangled store opens empty rather than failing, and what waits after a reopen still reaches the server.",
  authority: "#67, #79; src/web/lib/outbox.ts constructor and persist()",
  limits:
    "localStorage is the in-memory stand-in from test/web/fake-server.ts; two tabs sharing one store at once are not modelled.",
  histories: fc.array<Session>(
    fc.oneof(
      fc.record({
        type: fc.constant("save" as const),
        id,
        body: fc.constantFrom("", "one", "two"),
      }),
      fc.record({ type: fc.constant("delete" as const), id }),
      fc.constantFrom<Session>({ type: "reopen" }, { type: "reopen-corrupt" }, { type: "sync" }),
    ),
    { maxLength: 20 },
  ),
  states: ["reopened-with-pending", "reopened-corrupt", "numbered-after-reopen"],
  constructed: [
    {
      name: "writes left waiting survive a reopen, and new ones are numbered after them",
      enters: ["reopened-with-pending", "numbered-after-reopen"],
      history: [
        { type: "save", id: "note-a", body: "one" },
        { type: "save", id: "note-b", body: "two" },
        { type: "sync" },
        { type: "save", id: "note-c", body: "one" },
        { type: "reopen" },
        { type: "save", id: "note-a", body: "two" },
      ],
    },
    {
      name: "a mangled store opens empty",
      enters: ["reopened-corrupt"],
      history: [{ type: "save", id: "note-a", body: "one" }, { type: "reopen-corrupt" }],
    },
  ],
  model: (ops) => {
    const notes = new Map<string, string>();
    let queue: Waiting[] = [];
    // Notes whose waiting save started from the server's version.
    const based = new Set<string>();
    let seq = 0;
    const seen: Waiting[][] = [];
    const send = () => {
      for (const w of queue) {
        if (w.op === "delete") notes.delete(w.id);
        else if (based.has(w.id) || w.body!.trim()) notes.set(w.id, w.body!);
      }
      queue = [];
    };
    for (const op of ops) {
      if (op.type === "reopen" || op.type === "reopen-corrupt") {
        if (op.type === "reopen-corrupt") queue = [];
        seq = Math.max(0, ...queue.map((w) => w.seq));
        seen.push([...queue]);
      } else if (op.type === "sync") send();
      else {
        const waiting = queue.find((w) => w.id === op.id);
        if (waiting?.op !== "save") {
          if (notes.has(op.id)) based.add(op.id);
          else based.delete(op.id);
        }
        const next = {
          op: op.type,
          id: op.id,
          seq: ++seq,
          ...(op.type === "save" && { body: op.body }),
        };
        if (waiting) queue[queue.indexOf(waiting)] = next;
        else queue.push(next);
      }
    }
    const end = [...queue];
    send();
    return { seen, end, notes: byId(notes) };
  },
  run: async (ops, reach) => {
    const s = server();
    const storage = memoryStorage();
    let outbox = new Outbox(storage);
    let syncer = new Syncer(outbox, s.remote);
    let reopened = 0;
    const seen: Waiting[][] = [];
    const shown = () =>
      outbox.all().map((p) => ({
        op: p.op,
        id: p.id,
        seq: p.seq,
        ...(p.op === "save" && { body: p.fields.body }),
      }));
    for (const op of ops) {
      if (op.type === "reopen" || op.type === "reopen-corrupt") {
        if (op.type === "reopen-corrupt") {
          storage.setItem("pad-outbox", "{not json");
          reach("reopened-corrupt");
        } else if (outbox.all().length) reach("reopened-with-pending");
        outbox = new Outbox(storage);
        syncer = new Syncer(outbox, s.remote);
        reopened = Math.max(0, ...outbox.all().map((p) => p.seq));
        seen.push(shown());
      } else if (op.type === "sync") await syncer.run();
      else {
        const note = s.notes.get(op.id);
        if (op.type === "delete") outbox.delete(op.id);
        else outbox.save(op.id, fields({ body: op.body }), note ? baseOf(note) : null);
        if (reopened && outbox.get(op.id)!.seq > reopened) reach("numbered-after-reopen");
      }
    }
    const end = shown();
    await syncer.run();
    return { seen, end, notes: bodies(s.notes) };
  },
});
