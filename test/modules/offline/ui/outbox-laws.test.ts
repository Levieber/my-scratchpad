// The outbox's promises as laws: generated histories of edits, deletes, dropped
// connections, agents' writes and closed tabs, run through Outbox and Syncer, and checked against
// models below that know nothing of how either works.
import { law } from "@test/laws";
import { fakeServer, fields, memoryStorage } from "@test/modules/offline/ui/fake-server";
import * as fc from "fast-check";

import { baseOf, Outbox } from "@/modules/offline/ui/helpers/outbox";
import { localNote } from "@/modules/offline/ui/helpers/pending";
import { Syncer } from "@/modules/offline/ui/helpers/sync";
import type { Note } from "@/shared/domain/domain";

const IDS = ["note-a", "note-b", "note-c"] as const;
type Id = (typeof IDS)[number];
const anId = fc.constantFrom(...IDS);
const KEY = "outbox-laws";

/** The connection drops, comes back, loses the next write's answer, or the tab tries to send. */
type Net = { type: "offline" } | { type: "online" } | { type: "sync" } | { type: "lose-answer" };
const net = fc.constantFrom<Net>(
  { type: "offline" },
  { type: "online" },
  { type: "sync" },
  { type: "lose-answer" },
);

const byId = <T>(entries: Iterable<[string, T]>) =>
  Object.fromEntries([...entries].toSorted(([a], [b]) => a.localeCompare(b)));
const bodies = (notes: Map<string, Note>) => byId([...notes].map(([k, n]) => [k, n.body]));

/** The ids given to notes whose own was taken, in order. */
const copyId = (n: number) => `copy-${n}`;
const copyIds = () => {
  let n = 0;
  return () => copyId(++n);
};

/** Sends what waits; a send made offline that leaves writes waiting enters `queued-offline`. */
async function send(syncer: Syncer, outbox: Outbox, reach: (s: "queued-offline") => void) {
  const result = await syncer.run();
  if (result.status === "offline" && outbox.all().length) reach("queued-offline");
}

/**
 * What waits to be sent, as the person would expect it: one write per note, the last one made,
 * in the order the notes were first written since the last send. A save remembers whether it
 * started from the server's version: a note made here and left empty is never sent.
 */
class Queue {
  waiting: { id: Id; body: string | null; based: boolean; sent: string[] }[] = [];
  /** The next write of any kind gets through and its answer doesn't. */
  losesNext = false;
  private copies = 0;

  write(id: Id, body: string | null, onServer: boolean) {
    const prev = this.waiting.find((w) => w.id === id);
    if (prev && prev.body !== null && body === null && !prev.based && !prev.sent.length) {
      this.waiting.splice(this.waiting.indexOf(prev), 1);
      return;
    }
    // An edit on top of a waiting one started where that one did.
    const based = prev && prev.body !== null ? prev.based : onServer;
    // A delete remembers what an unanswered create sent; a save after a delete starts over.
    const sent = prev && (body === null || prev.body !== null) ? prev.sent : [];
    if (prev) Object.assign(prev, { body, based, sent });
    else this.waiting.push({ id, body, based, sent });
  }

  /**
   * Sends to `notes` in order; the writes the server saw. Offline, it stops at the first write
   * that needs the server, but a new note left empty before it needs nothing and is dropped.
   * Deleted notes move to `trash` (soft-delete). A new note whose id is taken, in the trash too, is made under another, unless what has the
   * id is what an unanswered create of it sent.
   */
  send(notes: Map<string, string>, trash: Set<string>, online = true): string[] {
    const writes: string[] = [];
    while (this.waiting.length) {
      const { id, body, based, sent } = this.waiting[0]!;
      const local = body !== null && !based && !body.trim();
      if (!local && !online) {
        // The tab can't tell a create that never left from one whose answer was lost.
        if (body !== null && !based) sent.push(body);
        break;
      }
      this.waiting.shift();
      if (body === null) {
        const ours = !sent.length || sent.includes(notes.get(id) ?? "");
        if (ours && notes.delete(id)) {
          trash.add(id);
          writes.push(`delete ${id}`);
          if (this.losesNext) {
            this.losesNext = false;
            this.waiting.unshift({ id, body, based, sent });
            break;
          }
        }
      } else if (!local) {
        const ours = based || sent.includes(notes.get(id) ?? "");
        const taken = notes.has(id) || trash.has(id);
        const to = taken && !ours ? copyId(++this.copies) : id;
        const created = !taken || !ours;
        if (created) writes.push(`create ${to} ${body}`);
        else writes.push(`update ${id} ${body}`);
        notes.set(to, body);
        if (this.losesNext) {
          this.losesNext = false;
          this.waiting.unshift({ id, body, based, sent: [...sent, body] });
          break;
        }
      }
    }
    return writes;
  }
}

// ── Every write accepted offline reaches the server once, in order ──────────────────────────────

type Write =
  | Net
  /** `fresh`: the editor has no server version to start from (a note made here). */
  | { type: "save"; id: Id; body: string; fresh: boolean }
  | { type: "delete"; id: Id };

law("outbox: every write accepted offline reaches the server once, in order", {
  statement:
    "Each note's last queued write reaches the server exactly once, notes in the order they were first queued since the last send; a new note left empty is never created, a delete of a missing note is not an error, a write whose answer was lost is recovered without duplicating a note, and a new note whose id another note has is made under one of its own, leaving the other as it is, as does a delete of a note whose create was never answered.",
  authority: "src/modules/offline/ui/helpers/outbox.ts and sync.ts",
  limits:
    "One tab, no writes from elsewhere (the next law has those). A note that says exactly what an unanswered create sent counts as that create's. A copy whose own answer is lost is made again. The in-memory server of test/modules/offline/ui/fake-server.ts.",
  inputs: fc.record({
    seeded: fc.subarray([...IDS]),
    ops: fc.array<Write>(
      fc.oneof(
        net,
        fc.record({
          type: fc.constant("save" as const),
          id: anId,
          body: fc.constantFrom("", "one", "two", "three\nfour"),
          fresh: fc.boolean(),
        }),
        fc.record({ type: fc.constant("delete" as const), id: anId }),
      ),
      { maxLength: 20 },
    ),
  }),
  states: [
    "coalesced",
    "queued-offline",
    "dropped-empty",
    "dropped-offline",
    "lost-create",
    "taken-id",
    "delete-missing",
  ],
  constructed: [
    {
      name: "edits made offline to one note are sent once, with the last",
      enters: ["coalesced", "queued-offline"],
      input: {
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
      input: { seeded: [], ops: [{ type: "save", id: "note-a", body: "", fresh: true }] },
    },
    {
      // Found by a random campaign: the edit typed after the drop goes after the delete.
      name: "a new note left empty is dropped even offline, and typing on queues it again",
      enters: ["dropped-offline", "queued-offline"],
      input: {
        seeded: ["note-b"],
        ops: [
          { type: "offline" },
          { type: "save", id: "note-c", body: "", fresh: true },
          { type: "delete", id: "note-b" },
          { type: "sync" },
          { type: "save", id: "note-c", body: "two", fresh: true },
        ],
      },
    },
    {
      name: "a create whose answer was lost becomes an update",
      enters: ["lost-create"],
      input: {
        seeded: [],
        ops: [
          { type: "lose-answer" },
          { type: "save", id: "note-a", body: "one", fresh: true },
          { type: "sync" },
          { type: "save", id: "note-a", body: "two", fresh: true },
        ],
      },
    },
    {
      name: "a new note whose id another note has leaves that one alone",
      enters: ["taken-id"],
      input: {
        seeded: ["note-a"],
        ops: [{ type: "save", id: "note-a", body: "two", fresh: true }],
      },
    },
    {
      name: "a delete of a note the server doesn't have",
      enters: ["delete-missing"],
      input: { seeded: [], ops: [{ type: "delete", id: "note-c" }] },
    },
    {
      name: "a new note whose id one in the trash has leaves that one there",
      enters: ["taken-id"],
      input: {
        seeded: ["note-c"],
        ops: [
          { type: "delete", id: "note-c" },
          { type: "sync" },
          { type: "save", id: "note-c", body: "two", fresh: true },
        ],
      },
    },
  ],
  model: ({ seeded, ops }) => {
    const notes = new Map<string, string>(seeded.map((k) => [k, `seed ${k}`]));
    const trash = new Set<string>();
    const queue = new Queue();
    const writes: string[] = [];
    let online = true;
    for (const op of ops) {
      if (op.type === "offline" || op.type === "online") online = op.type === "online";
      else if (op.type === "sync") writes.push(...queue.send(notes, trash, online));
      else if (op.type === "lose-answer") queue.losesNext = true;
      else if (op.type === "delete") queue.write(op.id, null, false);
      else queue.write(op.id, op.body, !op.fresh && notes.has(op.id));
    }
    writes.push(...queue.send(notes, trash), ...queue.send(notes, trash));
    return { writes, notes: byId(notes), pending: 0 };
  },
  run: async ({ seeded, ops }, reach) => {
    const s = fakeServer();
    const makeId = copyIds();
    for (const k of seeded) await s.remote.create({ id: k, body: `seed ${k}` });
    s.writes.length = 0;
    s.state.calls.length = 0;
    const outbox = new Outbox(memoryStorage(), KEY);
    const syncer = new Syncer(outbox, s.remote, makeId);
    syncer.onSettled((o) => {
      if (o.sent.op === "save" && !o.note)
        reach(s.state.offline ? "dropped-offline" : "dropped-empty");
    });
    for (const op of ops) {
      if (op.type === "offline" || op.type === "online") s.state.offline = op.type === "offline";
      else if (op.type === "sync") await send(syncer, outbox, reach);
      else if (op.type === "lose-answer") s.state.losesNext = true;
      else {
        if (outbox.get(op.id)) reach("coalesced");
        const note = s.notes.get(op.id);
        if (op.type === "delete") outbox.delete(op.id, note ? baseOf(note) : null);
        else outbox.save(op.id, fields({ body: op.body }), !op.fresh && note ? baseOf(note) : null);
      }
    }
    s.state.offline = false;
    // Twice: the first may lose an answer.
    await syncer.run();
    await syncer.run();
    // A call the server refused: a delete of a note it doesn't have.
    const tried = (call: string) => s.state.calls.filter((c) => c === call).length;
    const made = (call: string) => s.writes.filter((w) => w.startsWith(`${call} `)).length;
    if (s.state.calls.includes("get")) reach("lost-create");
    if (s.writes.some((w) => w.startsWith("create copy-"))) reach("taken-id");
    if (tried("delete") > made("delete")) reach("delete-missing");
    return { writes: s.writes, notes: bodies(s.notes), pending: outbox.all().length };
  },
});

// ── A write's final text is what the person last typed ──────────────────────────────────────────

type Typing =
  | Net
  /** The person rewrites the note's first line. */
  | { type: "type"; text: string }
  /** The person types while the next write is on its way to the server. */
  | { type: "type-while-sending"; text: string }
  /** An agent appends a line, on the server. */
  | { type: "append"; text: string };

law("outbox: a write's final text is what the person last typed", {
  statement:
    "Once everything is sent, the note's first line is what the person last typed and every line an agent appended meanwhile is kept, in order, without a conflict.",
  authority: "src/modules/offline/ui/helpers/outbox.ts settle() and sync.ts mergeFields",
  limits:
    "One note whose first line only the person edits and whose end only agents append to, past a line neither touches (edits to the same lines conflict by design: test/modules/offline/ui/sync.test.ts). When an unanswered write landed on the server, an agent appended on top of it, and the person then rewrote the first line before the next sync, the merge keeps both texts in a conflict rather than guessing whether the earlier text was ours. The editor shows the server's note whenever nothing of it is waiting and it is online.",
  inputs: fc.array<Typing>(
    fc.oneof(
      net,
      fc.record({
        type: fc.constantFrom("type" as const, "type-while-sending" as const),
        text: fc.constantFrom("draft", "plan", "done", "build log"),
      }),
      fc.record({ type: fc.constant("append" as const), text: fc.constantFrom("a", "b", "c") }),
    ),
    { maxLength: 20 },
  ),
  states: ["queued-offline", "merged", "typed-while-sending", "merged-then-typed", "lost-answer"],
  constructed: [
    {
      name: "an edit made offline merges with an agent's append",
      enters: ["queued-offline", "merged"],
      input: [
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
      input: [
        { type: "type", text: "draft" },
        { type: "type-while-sending", text: "plan" },
        { type: "sync" },
      ],
    },
    {
      name: "typing on while a merged write is out",
      enters: ["merged", "merged-then-typed"],
      input: [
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
    {
      name: "an edit whose answer is lost still merges cleanly with an agent's append",
      enters: ["lost-answer", "merged"],
      input: [
        { type: "type", text: "draft" },
        { type: "lose-answer" },
        { type: "sync" },
        { type: "append", text: "a" },
      ],
    },
    {
      name: "typing on after a lost answer doesn't conflict with your own earlier text",
      enters: ["lost-answer"],
      input: [
        { type: "type", text: "draft" },
        { type: "lose-answer" },
        { type: "sync" },
        { type: "type", text: "build log" },
      ],
    },
  ],
  model: (ops) => {
    let first = "start";
    let baseFirst = "start";
    const appended: string[] = [];
    let waiting = false;
    let typedOnTheWay: string | null = null;
    let online = true;
    let losesNext = false;
    // What an unanswered write already put on the server, and whether an agent wrote since `base`.
    let unanswered: string | null = null;
    let appendedSinceBase = false;
    let conflict = false;
    const sendAll = () => {
      if (!online || !waiting) return;
      const lost = losesNext;
      losesNext = false;
      const landedBefore = unanswered !== null && appendedSinceBase && first !== unanswered;
      if (landedBefore) {
        if (first === baseFirst) first = unanswered!;
        else conflict = true;
      }
      if (lost) {
        unanswered = first;
        waiting = true;
        if (typedOnTheWay !== null) first = typedOnTheWay;
        typedOnTheWay = null;
        return;
      }
      baseFirst = first;
      unanswered = null;
      appendedSinceBase = false;
      // The write on its way picks up what was typed during it; that waits for the next send.
      waiting = typedOnTheWay !== null;
      if (typedOnTheWay !== null) first = typedOnTheWay;
      typedOnTheWay = null;
    };
    for (const op of ops) {
      if (op.type === "offline" || op.type === "online") online = op.type === "online";
      else if (op.type === "lose-answer") losesNext = true;
      else if (op.type === "sync") sendAll();
      else if (op.type === "type") {
        if (!waiting && online) {
          baseFirst = first;
          appendedSinceBase = false;
        }
        first = op.text;
        waiting = true;
      } else if (op.type === "type-while-sending") typedOnTheWay = op.text;
      else {
        appended.push(op.text);
        appendedSinceBase = true;
      }
    }
    online = true;
    losesNext = false;
    // What was typed on the way goes with the second send at the latest.
    sendAll();
    sendAll();
    return {
      first,
      appended: appended.map((a) => `- agent ${a}`),
      conflict,
      pending: 0,
    };
  },
  run: async (ops, reach) => {
    const s = fakeServer();
    const makeId = copyIds();
    const ID = "the-note";
    let known = await s.remote.create({ id: ID, body: "# start\n- step 1" });
    let view = known.body;
    const outbox = new Outbox(memoryStorage(), KEY);
    const syncer = new Syncer(outbox, s.remote, makeId);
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
    // The person types once the server has taken the write, before its answer is settled.
    let onTheWay: string | null = null;
    const { update } = s.remote;
    s.remote.update = async (...args) => {
      const before = s.writes.length;
      try {
        return await update(...args);
      } catch (e) {
        if (s.writes.length > before) reach("lost-answer");
        throw e;
      } finally {
        if (s.writes.length > before && onTheWay !== null) {
          reach("typed-while-sending");
          type(onTheWay);
          onTheWay = null;
        }
      }
    };
    const sync = async () => {
      await send(syncer, outbox, reach);
      if (idle()) refresh();
    };
    for (const op of ops) {
      if (op.type === "offline" || op.type === "online") s.state.offline = op.type === "offline";
      else if (op.type === "lose-answer") s.state.losesNext = true;
      else if (op.type === "sync") await sync();
      else if (op.type === "type") type(op.text);
      else if (op.type === "type-while-sending") onTheWay = op.text;
      else s.edit(ID, { body: `${s.notes.get(ID)!.body}\n- agent ${op.text}` });
    }
    s.state.offline = false;
    s.state.losesNext = false;
    for (let i = 0; i < 5 && outbox.all().length; i++) await sync();
    const lines = s.notes.get(ID)!.body.split("\n");
    const stepAt = lines.indexOf("- step 1");
    const head = lines.slice(0, stepAt);
    const first = conflict
      ? (head[head.indexOf("<<<<<<< your edit") + 1]?.replace(/^# /, "") ?? "")
      : (head[0]?.replace(/^# /, "") ?? "");
    return {
      first,
      appended: lines.slice(stepAt + 1),
      conflict,
      pending: outbox.all().length,
    };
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
  | { type: "sync" }
  | { type: "lose-answer" };

const shown = (waiting: { id: string; body: string | null }[]) =>
  waiting.map(({ id, body }) => (body === null ? `delete ${id}` : `save ${id} ${body}`));

law("outbox: nothing is lost when the tab closes with writes pending", {
  statement:
    "A reopened tab finds every write that was waiting, as it was and in the same order, and numbers new writes after them; a mangled store opens empty rather than failing, and what waits after a reopen still reaches the server.",
  authority: "src/modules/offline/ui/helpers/outbox.ts constructor and persist()",
  limits:
    "localStorage is the in-memory stand-in from test/modules/offline/ui/fake-server.ts; several tabs over one store are test/modules/offline/ui/outbox-lists.test.ts.",
  inputs: fc.array<Session>(
    fc.oneof(
      fc.record({
        type: fc.constant("save" as const),
        id: anId,
        body: fc.constantFrom("", "one", "two"),
      }),
      fc.record({ type: fc.constant("delete" as const), id: anId }),
      fc.constantFrom<Session>(
        { type: "reopen" },
        { type: "reopen-corrupt" },
        { type: "sync" },
        { type: "lose-answer" },
      ),
    ),
    { maxLength: 20 },
  ),
  states: [
    "reopened-with-pending",
    "reopened-corrupt",
    "numbered-after-reopen",
    "reopened-after-lost-answer",
  ],
  constructed: [
    {
      name: "writes left waiting survive a reopen, and new ones are numbered after them",
      enters: ["reopened-with-pending", "numbered-after-reopen"],
      input: [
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
      input: [{ type: "save", id: "note-a", body: "one" }, { type: "reopen-corrupt" }],
    },
    {
      name: "a tab reopened after a lost answer settles without making a second note",
      enters: ["reopened-with-pending", "reopened-after-lost-answer"],
      input: [
        { type: "save", id: "note-a", body: "one" },
        { type: "lose-answer" },
        { type: "sync" },
        { type: "reopen" },
      ],
    },
  ],
  model: (ops) => {
    const notes = new Map<string, string>();
    const trash = new Set<string>();
    const queue = new Queue();
    const seen: string[][] = [];
    for (const op of ops) {
      if (op.type === "reopen-corrupt") queue.waiting = [];
      if (op.type === "reopen" || op.type === "reopen-corrupt") seen.push(shown(queue.waiting));
      else if (op.type === "lose-answer") queue.losesNext = true;
      else if (op.type === "sync") queue.send(notes, trash);
      else queue.write(op.id, op.type === "save" ? op.body : null, notes.has(op.id));
    }
    const end = shown(queue.waiting);
    queue.losesNext = false;
    queue.send(notes, trash);
    return { seen, end, notes: byId(notes), misnumbered: [] };
  },
  run: async (ops, reach) => {
    const s = fakeServer();
    const makeId = copyIds();
    const storage = memoryStorage();
    let outbox = new Outbox(storage, KEY);
    let syncer = new Syncer(outbox, s.remote, makeId);
    const seen: string[][] = [];
    const now = () =>
      shown(outbox.all().map((p) => ({ id: p.id, body: p.op === "save" ? p.fields.body : null })));
    // A write made after a reopen must be numbered after every write the reopen found.
    let reopened = 0;
    const misnumbered: string[] = [];
    for (const op of ops) {
      if (op.type === "reopen" || op.type === "reopen-corrupt") {
        if (op.type === "reopen-corrupt") {
          storage.setItem(KEY, "{not json");
          reach("reopened-corrupt");
        } else if (outbox.all().length) {
          reach("reopened-with-pending");
          if (outbox.all().some((p) => p.tried)) reach("reopened-after-lost-answer");
        }
        outbox = new Outbox(storage, KEY);
        syncer = new Syncer(outbox, s.remote, makeId);
        reopened = Math.max(0, ...outbox.all().map((p) => p.seq));
        seen.push(now());
      } else if (op.type === "lose-answer") s.state.losesNext = true;
      else if (op.type === "sync") await syncer.run();
      else {
        const note = s.notes.get(op.id);
        if (op.type === "delete") outbox.delete(op.id, note ? baseOf(note) : null);
        else outbox.save(op.id, fields({ body: op.body }), note ? baseOf(note) : null);
        // Deleted before it was ever sent, it waits for nothing.
        const seq = outbox.get(op.id)?.seq;
        if (seq === undefined) continue;
        if (seq <= reopened) misnumbered.push(`${op.type} ${op.id}: ${seq} <= ${reopened}`);
        else if (reopened) reach("numbered-after-reopen");
      }
    }
    const end = now();
    s.state.losesNext = false;
    await syncer.run();
    return { seen, end, notes: bodies(s.notes), misnumbered };
  },
});

// ── A delete takes only what the person had seen ────────────────────────────────────────────────

type Deleting =
  | Net
  /** The list is read again, as a poll does. */
  | { type: "read" }
  | { type: "type"; text: string }
  | { type: "delete" }
  | { type: "undo" }
  /** Someone else writes in the note, on the server. */
  | { type: "change"; text: string };

const step = fc.oneof(
  net,
  fc.constantFrom<Deleting>({ type: "read" }, { type: "delete" }, { type: "undo" }),
  fc.record({ type: fc.constant("type" as const), text: fc.constantFrom("draft", "plan") }),
  fc.record({ type: fc.constant("change" as const), text: fc.constantFrom("a", "b") }),
);

law("outbox: a delete takes no text the person hadn't seen, and Undo brings all of it back", {
  statement:
    "A note in the trash says only what the person had read or typed by the time they deleted it. One that stays, or whose delete was undone, is there once, with what they typed last. Nothing waits once everything is sent.",
  authority: "src/modules/offline/ui/helpers/outbox.ts delete() and undelete(), sync.ts push()",
  limits:
    "One note, the server's or made here. Someone else's change is an added line that no other has, so a text that was seen can't come back by chance, and none comes before the server answered for a note made here: that one is another note then.",
  inputs: fc.record({
    made: fc.boolean(),
    ops: fc.array<Deleting>(step, { maxLength: 16 }),
  }),
  states: ["deleted", "left-alone", "typed-then-deleted", "undone-unanswered", "undone-made"],
  constructed: [
    {
      name: "a note as it was read",
      enters: ["deleted"],
      input: { made: false, ops: [{ type: "delete" }] },
    },
    {
      name: "a note that changed since",
      enters: ["left-alone"],
      input: { made: false, ops: [{ type: "change", text: "a" }, { type: "delete" }] },
    },
    {
      name: "one typed in and deleted offline, changed meanwhile",
      enters: ["typed-then-deleted", "left-alone"],
      input: {
        made: false,
        ops: [
          { type: "offline" },
          { type: "type", text: "draft" },
          { type: "delete" },
          { type: "change", text: "b" },
        ],
      },
    },
    {
      name: "a delete whose answer was lost, undone",
      enters: ["undone-unanswered"],
      input: {
        made: false,
        ops: [{ type: "delete" }, { type: "lose-answer" }, { type: "sync" }, { type: "undo" }],
      },
    },
    {
      name: "a note made here, deleted and undone with no answer to any of it",
      enters: ["undone-made"],
      input: {
        made: true,
        ops: [
          { type: "lose-answer" },
          { type: "sync" },
          { type: "delete" },
          { type: "lose-answer" },
          { type: "sync" },
          { type: "undo" },
        ],
      },
    },
  ],
  model: () => ({ unseen: [] as string[], lost: false, elsewhere: [] as string[], pending: 0 }),
  run: async ({ made, ops }, reach) => {
    const s = fakeServer();
    const ID = "the-note";
    const outbox = new Outbox(memoryStorage(), KEY);
    const syncer = new Syncer(outbox, s.remote, copyIds());
    let known = localNote(ID, fields({ body: "start" }));
    let answered = !made;
    if (made) outbox.save(ID, fields({ body: "start" }), null);
    else known = await s.remote.create({ id: ID, body: "start" });
    const seen = new Set(["start"]);
    const see = (body: string) => body.split("\n").forEach((each) => seen.add(each));
    let deleted = false;
    let typed = "";
    let others = 0;
    syncer.onSettled(({ sent, note }) => {
      if (sent.op === "delete") reach(note ? "left-alone" : "deleted");
      else if (note && !answered) {
        answered = true;
        known = note;
      }
    });
    for (const op of ops) {
      const there = s.notes.get(ID);
      if (op.type === "offline" || op.type === "online") s.state.offline = op.type === "offline";
      else if (op.type === "lose-answer") s.state.losesNext = true;
      else if (op.type === "sync") await send(syncer, outbox, () => {});
      else if (op.type === "change") {
        if (there && answered) s.edit(ID, { body: `${there.body}\n${op.text} ${++others}` });
      } else if (op.type === "undo") {
        if (!deleted) continue;
        if (outbox.get(ID) && s.trash.has(ID)) reach("undone-unanswered");
        if (!answered) reach("undone-made");
        outbox.undelete(known);
        deleted = false;
      } else if (deleted) continue;
      else if (op.type === "read") {
        if (!there || outbox.get(ID) || s.state.offline) continue;
        known = there;
        see(there.body);
      } else if (op.type === "type") {
        const body = `${op.text}\n${known.body}`;
        outbox.save(ID, fields({ body }), answered ? baseOf(known) : null);
        typed = op.text;
        see(body);
      } else {
        if (outbox.get(ID)) reach("typed-then-deleted");
        outbox.delete(ID, baseOf(known));
        deleted = true;
      }
    }
    s.state.offline = false;
    s.state.losesNext = false;
    await syncer.run();
    await syncer.run();
    const gone = s.trash.get(ID)?.body.split("\n") ?? [];
    const kept = s.notes.get(ID)?.body;
    return {
      unseen: gone.filter((each) => !seen.has(each)),
      lost: kept === undefined ? !deleted : !kept.includes(typed),
      elsewhere: [...s.notes.keys()].filter((id) => id !== ID),
      pending: outbox.all().length,
    };
  },
});
