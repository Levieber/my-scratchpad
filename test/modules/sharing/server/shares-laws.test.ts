// Share links stated as a law over the real store: who can read what through a link, after any
// history of sharing, revoking, renewing and trips to the trash.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as fc from "fast-check";

import { Store, type UserStoreShape } from "@/app/storage/store";
import type { ShareAddress } from "@/modules/sharing/domain/share-address";
import { addressOf } from "@/modules/sharing/storage/shares";

type Slot = 0 | 1 | 2 | 3;
type Op =
  | { do: "share"; on: Slot; with: Slot[] }
  | {
      do: "unshare" | "unshare-along" | "renew" | "standard" | "private" | "trash" | "restore";
      on: Slot;
    };

type State =
  | "shared"
  | "brought-in"
  | "revoked"
  | "revoked-with-host"
  | "own-kept"
  | "renewed"
  | "standard"
  | "kept-exposed"
  | "revoked-by-trash"
  | "restored-unshared";

const slot = fc.constantFrom<Slot>(0, 1, 2, 3);
const op: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      do: fc.constant("share" as const),
      on: slot,
      with: fc.uniqueArray(slot, { maxLength: 2 }),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      do: fc.constantFrom(
        "unshare" as const,
        "unshare-along" as const,
        "renew" as const,
        "standard" as const,
        "private" as const,
        "trash" as const,
        "restore" as const,
      ),
      on: slot,
    }),
  },
);

/** A note's link: the secret that opens it, the note whose link brought it in, and its address. */
type Link = { token: string; via: Slot | null; address: ShareAddress };

law<Op[], void, State>("shares: which links open which notes", {
  statement:
    "A link opens its own note, and only while that note is shared and out of the trash. Revoking a link, or putting its note in the trash, ends every link it brought in, theirs included; ending only what it brought in keeps its own, and every link that was there before it; renewing one ends its old secret alone. A new address keeps the secret, so one that hosts may have logged never becomes private. A secret that ended never opens anything again, and every link revoked by hand is in the activity log.",
  authority: "src/modules/sharing/storage/shares.ts; docs/architecture.md, Security and access",
  limits:
    "What the public page shows of a note, and links made with the secret in the path, are test/modules/sharing/server/shares.test.ts.",
  inputs: fc.array(op, { minLength: 2, maxLength: 12 }),
  runs: 10,
  states: [
    "shared",
    "brought-in",
    "revoked",
    "revoked-with-host",
    "own-kept",
    "renewed",
    "standard",
    "kept-exposed",
    "revoked-by-trash",
    "restored-unshared",
  ],
  constructed: [
    {
      name: "revoking a link ends the ones it brought in, and leaves another's",
      enters: ["shared", "brought-in", "revoked", "revoked-with-host"],
      input: [
        { do: "share", on: 0, with: [1] },
        { do: "share", on: 2, with: [] },
        { do: "unshare", on: 0 },
      ],
    },
    {
      name: "revoking a link ends what was brought in by a note it brought in",
      enters: ["brought-in", "revoked-with-host"],
      input: [
        { do: "share", on: 0, with: [1] },
        { do: "share", on: 1, with: [2] },
        { do: "unshare", on: 0 },
      ],
    },
    {
      name: "ending only what a link brought in keeps it, and a note shared on its own",
      enters: ["shared", "brought-in", "own-kept"],
      input: [
        { do: "share", on: 3, with: [] },
        { do: "share", on: 0, with: [1, 3] },
        { do: "share", on: 1, with: [2] },
        { do: "unshare-along", on: 0 },
      ],
    },
    {
      name: "a link asked for again still ends with the one that brought it in",
      enters: ["brought-in", "own-kept"],
      input: [
        { do: "share", on: 0, with: [1] },
        { do: "share", on: 1, with: [] },
        { do: "unshare-along", on: 0 },
      ],
    },
    {
      name: "a renewed link opens with its new secret alone, and what it brought in stays",
      enters: ["renewed", "brought-in"],
      input: [
        { do: "share", on: 0, with: [1] },
        { do: "renew", on: 0 },
      ],
    },
    {
      name: "a link given a standard address opens as before, and isn't private again by asking",
      enters: ["shared", "standard", "kept-exposed", "renewed"],
      input: [
        { do: "share", on: 0, with: [] },
        { do: "standard", on: 0 },
        { do: "private", on: 0 },
        { do: "renew", on: 0 },
      ],
    },
    {
      name: "a note back from the trash is no longer shared",
      enters: ["revoked-by-trash", "restored-unshared"],
      input: [
        { do: "share", on: 0, with: [1] },
        { do: "trash", on: 0 },
        { do: "restore", on: 0 },
      ],
    },
  ],
  check: async (ops, reach) => {
    const fixture = await testStore();
    try {
      const store = <A, E>(f: (s: UserStoreShape) => Effect.Effect<A, E>) =>
        fixture.run(Effect.flatMap(ownerStore, f));
      const ids: string[] = [];
      for (const title of ["a", "b", "c", "d"])
        ids.push((await store((s) => s.create({ title }))).id);
      const idOf = (on: Slot) => ids[on]!;
      const slotOf = (id: string) => ids.indexOf(id) as Slot;

      const links = new Map<Slot, Link>();
      const trashed = new Set<Slot>();
      const ended = new Set<string>();
      /** Ends the note's link and, through each it brought in, theirs. Which ones it ended. */
      const end = (on: Slot): Slot[] => {
        const link = links.get(on);
        if (!link) return [];
        links.delete(on);
        ended.add(link.token);
        return [on, ...endAlong(on)];
      };
      const endAlong = (on: Slot): Slot[] =>
        [...links].filter(([, l]) => l.via === on).flatMap(([held]) => end(held));
      const latest = async () => (await store((s) => s.activity({ limit: 1 })))[0]?.id ?? 0;

      for (const step of ops) {
        const id = idOf(step.on);
        const before = await latest();
        const outcome = await store((s): Effect.Effect<Option.Option<unknown>> => {
          switch (step.do) {
            case "share":
              return Effect.option(s.share(id, step.with.map(idOf)));
            case "unshare":
              return Effect.option(s.unshare(id));
            case "unshare-along":
              return Effect.option(s.unshareAlong(id));
            case "renew":
              return Effect.option(s.renewShare(id));
            case "standard":
            case "private":
              return Effect.option(s.share(id, [], "human", step.do));
            case "trash":
              return Effect.option(s.delete(id));
            case "restore":
              return Effect.option(s.restore(id));
            default:
              return step satisfies never;
          }
        });
        const inTrash = trashed.has(step.on);
        const allowed = {
          share: !inTrash,
          unshare: !inTrash,
          "unshare-along": !inTrash,
          renew: links.has(step.on),
          standard: !inTrash,
          private: !inTrash && links.get(step.on)?.address !== "standard",
          trash: !inTrash,
          restore: inTrash,
        }[step.do];
        expect([step.do, Option.isSome(outcome)]).toEqual([step.do, allowed]);
        if (step.do === "private" && !inTrash && !allowed) reach("kept-exposed");
        if (!allowed) continue;

        const rows = new Map((await store((s) => s.shares)).map((r) => [slotOf(r.note_id), r]));
        if (step.do === "share") {
          for (const on of [step.on, ...step.with]) {
            if (links.has(on) || trashed.has(on)) continue;
            const via = on === step.on ? null : step.on;
            links.set(on, { token: rows.get(on)?.token ?? "none", via, address: "private" });
            reach(via === null ? "shared" : "brought-in");
          }
        } else if (step.do === "standard" || step.do === "private") {
          const token = links.get(step.on)?.token ?? rows.get(step.on)?.token ?? "none";
          const via = links.get(step.on)?.via ?? null;
          links.set(step.on, { token, via, address: step.do });
          reach(step.do === "standard" ? "standard" : "shared");
        } else if (step.do === "renew") {
          const old = links.get(step.on)!;
          ended.add(old.token);
          links.set(step.on, { ...old, token: rows.get(step.on)?.token ?? "none" });
          reach("renewed");
        } else if (step.do === "restore") {
          trashed.delete(step.on);
          reach("restored-unshared");
        } else {
          const gone = step.do === "unshare-along" ? endAlong(step.on) : end(step.on);
          if (step.do === "trash") {
            trashed.add(step.on);
            if (gone.length > 0) reach("revoked-by-trash");
          } else {
            const logged = (await store((s) => s.activity({ limit: 100 })))
              .filter((e) => e.id > before && e.action === "note.unshare")
              .map((e) => slotOf(e.target));
            expect(new Set(logged)).toEqual(new Set(gone));
            expect(logged).toHaveLength(gone.length);
            if (step.do === "unshare-along") {
              if (gone.length > 0) reach("own-kept");
            } else {
              if (gone.length > 0) reach("revoked");
              if (gone.length > 1) reach("revoked-with-host");
            }
          }
        }

        expect(
          new Map(
            [...rows].map(([on, r]): [Slot, Link] => [
              on,
              {
                token: r.token,
                via: r.via === null ? null : slotOf(r.via),
                address: addressOf(r.options) ?? "private",
              },
            ]),
          ),
        ).toEqual(links);
        const open = (token: string) =>
          fixture.run(Effect.flatMap(Store, (s) => Effect.option(s.sharedNote(token))));
        for (const [on, { token, address }] of links)
          expect(Option.map(await open(token), (r) => [r.note.id, r.address])).toEqual(
            Option.some([idOf(on), address]),
          );
        for (const token of ended)
          expect([token, Option.isNone(await open(token))]).toEqual([token, true]);
      }
    } finally {
      await fixture.dispose();
    }
  },
});
