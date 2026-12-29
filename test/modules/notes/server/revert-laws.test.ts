// Undoing activity stated as laws over the real store: generated histories of what a person and
// an agent do to the same notes and view, then a revert of the agent's part.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as fc from "fast-check";

import type { UserStoreShape } from "@/app/storage/store";

const PERSON = "human";
const AGENT = "claude-code";
type Author = typeof PERSON | typeof AGENT;

/** Past the window in which one author's saves are one revision. */
const LATER = 6 * 60 * 1000;

type Slot = 0 | 1 | 2;
type Doing<K extends string, With = unknown> = K extends string ? { do: K } & With : never;
type Op =
  | Doing<
      "create" | "edit" | "pin" | "unpin" | "share" | "unshare" | "trash" | "restore",
      { on: Slot }
    >
  | Doing<"move", { on: Slot; to: "top" | "page-a" | "page-b" }>
  | Doing<"set-view" | "trash-view" | "restore-view" | "wait">;
type Step = { by: Author; op: Op };

const slot = fc.constantFrom<Slot>(0, 0, 0, 1, 2);
const anyOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      do: fc.constantFrom(
        "edit" as const,
        "edit" as const,
        "create" as const,
        "pin" as const,
        "unpin" as const,
        "share" as const,
        "unshare" as const,
        "trash" as const,
        "restore" as const,
      ),
      on: slot,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constant("move" as const),
      on: slot,
      to: fc.constantFrom("top" as const, "page-a" as const, "page-b" as const),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constantFrom("set-view" as const, "trash-view" as const, "restore-view" as const),
    }),
  },
  { weight: 1, arbitrary: fc.constant({ do: "wait" as const }) },
);
const stepBy = (by: Author) => anyOp.map((op): Step => ({ by, op }));
const person = (op: Op): Step => ({ by: PERSON, op });
const agent = (op: Op): Step => ({ by: AGENT, op });
const create = person({ do: "create", on: 0 });

const byId = (a: number, b: number) => a - b;

/** What a revert may change of a note or the view, each part on its own. */
type Parts = Record<string, string | boolean | null> & { trashed: boolean };
type Seen = Map<string, Parts>;

/** The store with two pages, a view and up to three notes, and `apply` to act on them. */
async function workspace() {
  const fixture = await testStore();
  const store = <A, E>(f: (s: UserStoreShape) => Effect.Effect<A, E>) =>
    fixture.run(Effect.flatMap(ownerStore, f));
  const page = async (title: string) => (await store((s) => s.create({ title }))).id;
  const pages = { top: null, "page-a": await page("A"), "page-b": await page("B") };
  const view = (await store((s) => s.createView({ name: "Plans", query: "start" }))).id;
  const ids = new Map<Slot, string>();
  let written = 0;

  /** Everything as it is, in the trash or not: read as an export with the trash reads it. */
  const look = async (): Promise<Seen> => {
    const data = await store((s) => s.exportData({}, { history: false, deleted: true }));
    const pinned = new Set(data.pins.map((p) => p.note_id));
    const shared = new Set((await store((s) => s.shares)).map((s) => s.note_id));
    const made = new Set(ids.values());
    return new Map<string, Parts>([
      ...data.notes
        .filter((n) => made.has(n.id))
        .map((n): [string, Parts] => [
          n.id,
          {
            body: n.body,
            parent: n.parent_id,
            pinned: pinned.has(n.id),
            shared: shared.has(n.id),
            trashed: "deleted_at" in n,
          },
        ]),
      ...data.views.map((v): [string, Parts] => [
        v.id,
        { query: v.query, trashed: "deleted_at" in v },
      ]),
    ]);
  };

  /** Does `op`, or nothing where it can't be done: a note not made yet, or in the trash. */
  const apply = async ({ by, op }: Step) => {
    if (op.do === "wait") {
      await fixture.advance(LATER);
      return;
    }
    // Every write moves the clock a little and says something no other says.
    await fixture.advance(1000);
    const text = `text ${++written}`;
    const write = (s: UserStoreShape): Effect.Effect<unknown, unknown> => {
      if (op.do === "set-view") return s.updateView(view, { query: text }, by);
      if (op.do === "trash-view") return s.deleteView(view, by);
      if (op.do === "restore-view") return s.restoreView(view, by);
      const id = ids.get(op.on);
      if (op.do === "create")
        return id === undefined
          ? Effect.tap(s.create({ body: text }, by), (n) => Effect.sync(() => ids.set(op.on, n.id)))
          : Effect.void;
      if (id === undefined) return Effect.void;
      switch (op.do) {
        case "edit":
          return s.update(id, { body: text }, by);
        case "move":
          return s.update(id, { parent_id: pages[op.to] }, by);
        case "pin":
          return s.pin(id, by);
        case "unpin":
          return s.unpin(id, by);
        case "share":
          return s.share(id, [], by);
        case "unshare":
          return s.unshare(id, by);
        case "trash":
          return s.delete(id, by);
        case "restore":
          return s.restore(id, by);
        default:
          return op satisfies never;
      }
    };
    await store((s) => Effect.ignore(write(s)));
  };

  const byAgent = async () =>
    (await store((s) => s.activity({ author: AGENT, limit: 500 }))).map((e) => e.id);
  const revert = (entries: readonly number[]) => store((s) => s.revert(entries));
  return { fixture, store, look, apply, byAgent, revert };
}

type Undone = "edit" | "move" | "pin" | "share" | "trash" | "create" | "view" | "link-lost";

law<{ before: Op[]; session: Op[] }, void, Undone>("revert: an agent's whole session", {
  statement:
    "Undoing everything an agent did since the person's last change puts every note and view back as it was, with nothing left to do by hand, and sends what the agent made to the trash. Only a link that a trip to the trash revoked stays revoked.",
  authority: "src/modules/activity/storage/revert.ts; docs/architecture.md, History and undoing",
  limits:
    "Three notes, one view and two pages that stay out of the trash. Links that bring other notes in, renamed views, the pin limit and purges are test/modules/notes/server/revert.test.ts.",
  inputs: fc.record({
    before: fc.array(anyOp, { maxLength: 8 }).map((ops) => [create.op, ...ops]),
    session: fc.array(anyOp, { minLength: 2, maxLength: 10 }),
  }),
  runs: 8,
  states: ["edit", "move", "pin", "share", "trash", "create", "view", "link-lost"],
  constructed: [
    {
      name: "each kind of change to one note, and the view's",
      enters: ["edit", "move", "pin", "share", "view"],
      input: {
        before: [create.op],
        session: [
          { do: "edit", on: 0 },
          { do: "move", on: 0, to: "page-a" },
          { do: "pin", on: 0 },
          { do: "share", on: 0 },
          { do: "set-view" },
        ],
      },
    },
    {
      name: "a shared note put in the trash comes back without its link",
      enters: ["trash", "link-lost"],
      input: {
        before: [create.op, { do: "share", on: 0 }],
        session: [{ do: "trash", on: 0 }],
      },
    },
    {
      name: "a note the agent made, edited and moved goes to the trash",
      enters: ["create"],
      input: {
        before: [create.op],
        session: [
          { do: "create", on: 1 },
          { do: "wait" },
          { do: "edit", on: 1 },
          { do: "move", on: 1, to: "page-b" },
        ],
      },
    },
  ],
  check: async ({ before, session }, reach) => {
    const { fixture, look, apply, byAgent, revert } = await workspace();
    try {
      for (const op of before) await apply(person(op));
      const was = await look();
      let now = was;
      const linksLost = new Set<string>();
      for (const op of session) {
        await apply(agent(op));
        const next = await look();
        for (const [id, parts] of next)
          if (parts.trashed && now.get(id)?.["shared"]) linksLost.add(id);
        now = next;
      }

      const entries = await byAgent();
      const result = await revert(entries);
      expect(result.needs_hand).toEqual([]);
      expect(result.reverted.map((e) => e.id).toSorted(byId)).toEqual(entries.toSorted(byId));

      const after = await look();
      for (const [id, parts] of after) {
        const old = was.get(id);
        const agents = now.get(id)!;
        if (!old) {
          expect(parts.trashed).toBe(true);
          reach("create");
          continue;
        }
        const lost = linksLost.has(id) && old["shared"] === true && parts["shared"] === false;
        expect([id, parts]).toEqual([id, lost ? { ...old, shared: false } : old]);
        if (lost) reach("link-lost");
        if (agents["body"] !== old["body"]) reach("edit");
        if (agents["parent"] !== old["parent"]) reach("move");
        if (agents["pinned"] !== old["pinned"]) reach("pin");
        if (agents["shared"] !== old["shared"]) reach("share");
        if (agents.trashed !== old.trashed) reach("trash");
        if (agents["query"] !== old["query"]) reach("view");
      }
    } finally {
      await fixture.dispose();
    }
  },
});

type Kept =
  | "reverted"
  | "needs-hand"
  | "kept-text"
  | "kept-place"
  | "kept-pin"
  | "kept-trash"
  | "kept-live"
  | "again";

law<{ steps: Step[]; pick: number[] }, void, Kept>("revert: what the person did since", {
  statement:
    "Undoing any of an agent's changes never changes what the person was the last to choose about a note or view: its text, page, pin, link, settings, or whether it is in the trash; nor does it send to the trash what they have written in since it was made or restored. Each entry asked for is either undone or answered with why not, and asking again for what was undone changes nothing.",
  authority: "src/modules/activity/storage/revert.ts; docs/architecture.md, History and undoing",
  limits:
    "A place the person chose that an agent had also put the note in: it reads the same as undoing the agent's later moves one by one, so the agent's first move can still be undone. The person never writes a text the agent also wrote. The rest as in the law above.",
  inputs: fc.record({
    steps: fc
      .array(fc.oneof(stepBy(PERSON), stepBy(AGENT)), { minLength: 3, maxLength: 16 })
      .map((steps) => [create, ...steps]),
    pick: fc.array(fc.nat({ max: 15 }), { maxLength: 6 }),
  }),
  runs: 8,
  states: [
    "reverted",
    "needs-hand",
    "kept-text",
    "kept-place",
    "kept-pin",
    "kept-trash",
    "kept-live",
    "again",
  ],
  constructed: [
    {
      name: "the person's edit over the agent's stays",
      enters: ["needs-hand", "kept-text", "again"],
      input: {
        steps: [create, agent({ do: "edit", on: 0 }), person({ do: "edit", on: 0 })],
        pick: [],
      },
    },
    {
      name: "a note stays where the person moved it after the agent did",
      enters: ["needs-hand", "kept-place"],
      input: {
        steps: [
          create,
          agent({ do: "move", on: 0, to: "page-a" }),
          person({ do: "move", on: 0, to: "page-b" }),
        ],
        pick: [],
      },
    },
    {
      name: "a note the person trashed again stays there, while the agent's pin goes",
      enters: ["reverted", "kept-trash"],
      input: {
        steps: [
          create,
          person({ do: "create", on: 1 }),
          person({ do: "trash", on: 0 }),
          agent({ do: "restore", on: 0 }),
          person({ do: "trash", on: 0 }),
          agent({ do: "pin", on: 1 }),
        ],
        pick: [],
      },
    },
    {
      name: "a pin the person made again stays",
      enters: ["needs-hand", "kept-pin"],
      input: {
        steps: [
          create,
          agent({ do: "pin", on: 0 }),
          person({ do: "unpin", on: 0 }),
          person({ do: "pin", on: 0 }),
        ],
        pick: [],
      },
    },
    {
      name: "what the agent made or restored stays out of the trash once the person writes in it",
      enters: ["needs-hand", "kept-live"],
      input: {
        steps: [
          create,
          agent({ do: "create", on: 1 }),
          person({ do: "edit", on: 1 }),
          person({ do: "trash-view" }),
          agent({ do: "restore-view" }),
          person({ do: "set-view" }),
        ],
        pick: [],
      },
    },
  ],
  check: async ({ steps, pick }, reach) => {
    const { fixture, look, apply, byAgent, revert } = await workspace();
    try {
      let now = await look();
      /** Who last changed each part of each thing (`<id> <part>`), and at which step. */
      const last = new Map<string, { by: Author; at: number }>();
      const agentsPlaces = new Set<string>();
      for (const [at, step] of steps.entries()) {
        await apply(step);
        const next = await look();
        for (const [id, parts] of next)
          for (const [part, value] of Object.entries(parts))
            if (now.get(id)?.[part] !== value) {
              last.set(`${id} ${part}`, { by: step.by, at });
              if (part === "parent" && step.by === AGENT) agentsPlaces.add(`${id} ${value}`);
            }
        now = next;
      }

      const all = await byAgent();
      // None picked asks for them all.
      const picked = [...new Set(pick.flatMap((i) => all[i] ?? []))];
      const asked = picked.length > 0 ? picked : all;
      if (asked.length === 0) return;
      const result = await revert(asked);
      const undone = result.reverted.map((e) => e.id);
      const left = result.needs_hand.map((c) => c.entry.id);
      expect([...undone, ...left].toSorted(byId)).toEqual(asked.toSorted(byId));
      if (undone.length > 0) reach("reverted");
      if (left.length > 0) reach("needs-hand");

      const after = await look();
      for (const [id, parts] of now) {
        const wrote = last.get(`${id} body`) ?? last.get(`${id} query`);
        const cameOrWent = last.get(`${id} trashed`);
        if (!parts.trashed && wrote?.by === PERSON && wrote.at > (cameOrWent?.at ?? -1)) {
          expect([id, after.get(id)?.trashed]).toEqual([id, false]);
          reach("kept-live");
        }
        for (const [part, value] of Object.entries(parts)) {
          if (last.get(`${id} ${part}`)?.by !== PERSON) continue;
          if (part === "parent" && agentsPlaces.has(`${id} ${value}`)) continue;
          expect([id, part, after.get(id)?.[part]]).toEqual([id, part, value]);
          if (part === "body") reach("kept-text");
          if (part === "parent") reach("kept-place");
          if (part === "pinned" && value) reach("kept-pin");
          if (part === "trashed" && value) reach("kept-trash");
        }
      }

      await revert(undone);
      expect(await look()).toEqual(after);
      reach("again");
    } finally {
      await fixture.dispose();
    }
  },
});
