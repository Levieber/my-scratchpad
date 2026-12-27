import { afterAll, beforeAll, expect } from "bun:test";

import { law } from "@test/laws";
import { testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as fc from "fast-check";

import { Store } from "@/app/storage/store";

const HOUR = 60 * 60 * 1000;
const PEOPLE = ["ana", "ben"] as const;
type Person = (typeof PEOPLE)[number];

let shared: Awaited<ReturnType<typeof testStore>>;
let runId = 0;

beforeAll(async () => {
  shared = await testStore();
});

afterAll(async () => {
  await shared.dispose();
});

type Step =
  | { do: "make" | "revoke" | "remove" | "restore"; who: Person }
  /** The link made `back` links ago. */
  | { do: "use"; back: number }
  | { do: "wait"; ms: number };

const who = fc.constantFrom(...PEOPLE);
const steps: fc.Arbitrary<Step[]> = fc.array(
  fc.oneof(
    { weight: 3, arbitrary: fc.record({ do: fc.constant("make" as const), who }) },
    { weight: 4, arbitrary: fc.record({ do: fc.constant("use" as const), back: fc.nat(3) }) },
    fc.record({
      do: fc.constantFrom("revoke" as const, "remove" as const, "restore" as const),
      who,
    }),
    fc.record({ do: fc.constant("wait" as const), ms: fc.constantFrom(1, HOUR / 2, HOUR) }),
  ),
  { maxLength: 14 },
);

law("a reset link works only as its account's newest, once, within its hour", {
  statement:
    "Whatever was made, used, revoked, removed, restored or waited for, a link sets its own account's password exactly when it is the newest of an active account that wasn't removed since, not revoked, unused and under an hour old; any other use changes no account.",
  authority: "src/modules/docs/server/manual/en/server-sign-in.md, Someone forgot their password",
  limits:
    "Who may make a link, and what their losing the right does, is in password-resets.test.ts.",
  inputs: steps,
  states: ["used", "spent", "expired", "replaced", "revoked", "removed"],
  constructed: [
    {
      name: "used twice",
      enters: ["used", "spent"],
      input: [
        { do: "make", who: "ana" },
        { do: "use", back: 0 },
        { do: "use", back: 0 },
      ],
    },
    {
      name: "used at its last hour's end",
      enters: ["expired"],
      input: [
        { do: "make", who: "ana" },
        { do: "wait", ms: HOUR },
        { do: "use", back: 0 },
      ],
    },
    {
      name: "replaced",
      enters: ["replaced"],
      input: [
        { do: "make", who: "ana" },
        { do: "make", who: "ana" },
        { do: "use", back: 1 },
      ],
    },
    {
      name: "revoked",
      enters: ["revoked"],
      input: [
        { do: "make", who: "ana" },
        { do: "revoke", who: "ana" },
        { do: "use", back: 0 },
      ],
    },
    {
      name: "removed and restored",
      enters: ["removed"],
      input: [
        { do: "make", who: "ana" },
        { do: "remove", who: "ana" },
        { do: "restore", who: "ana" },
        { do: "use", back: 0 },
      ],
    },
  ],
  runs: 100,
  check: async (history, reach) => {
    const id = runId++;
    const { run, advance } = shared;
    const withStore = <A, E>(f: (store: Store["Service"]) => Effect.Effect<A, E>) =>
      run(Effect.flatMap(Store, f) as Effect.Effect<A, never, Store>);
    const ids = {} as Record<Person, string>;
    for (const name of PEOPLE)
      ids[name] = (await withStore((store) => store.createUser(`${name}-${id}`))).id;
    const links: {
      who: Person;
      at: number;
      state: "live" | "spent" | "replaced" | "revoked" | "removed";
    }[] = [];
    const active = { ana: true, ben: true };
    const passwords: Record<Person, string | null> = { ana: null, ben: null };
    const end = (person: Person, state: "replaced" | "revoked" | "removed") => {
      for (const link of links)
        if (link.who === person && (link.state === "live" || link.state === "spent"))
          link.state = state;
    };
    let now = 0;
    for (const [i, step] of history.entries()) {
      if (step.do === "wait") {
        await advance(step.ms);
        now += step.ms;
      } else if (step.do === "make") {
        // The route makes none for a removed account.
        if (!active[step.who]) continue;
        end(step.who, "replaced");
        await withStore((store) =>
          store.createReset({
            user_id: ids[step.who],
            token_hash: `link-${id}-${links.length}`,
            created_by: null,
          }),
        );
        links.push({ who: step.who, at: now, state: "live" });
      } else if (step.do === "revoke") {
        const open = links.find((link) => link.who === step.who && link.state === "live");
        const ended = await withStore((store) =>
          store
            .revokeReset(ids[step.who])
            .pipe(Effect.match({ onFailure: () => false, onSuccess: () => true })),
        );
        expect(ended).toBe(open !== undefined);
        if (open) open.state = "revoked";
      } else if (step.do === "use") {
        const index = links.length - 1 - step.back;
        const link = links[index];
        if (!link) continue;
        const late = now - link.at >= HOUR;
        const tag = await withStore((store) =>
          store
            .acceptReset(`link-${id}-${index}`, `password-${i}`)
            .pipe(Effect.match({ onFailure: (e) => e._tag, onSuccess: ({ user_id }) => user_id })),
        );
        if (link.state === "live" && !late) {
          expect(tag).toBe(ids[link.who]);
          link.state = "spent";
          passwords[link.who] = `password-${i}`;
          reach("used");
        } else {
          expect(tag).toBe(
            link.state === "live" || link.state === "spent" ? "ResetExpired" : "ResetNotFound",
          );
          reach(link.state === "live" ? "expired" : link.state);
        }
      } else {
        const removing = step.do === "remove";
        if (active[step.who] !== removing) continue;
        active[step.who] = !removing;
        if (removing) end(step.who, "removed");
        await withStore((store) =>
          removing ? store.removeUser(ids[step.who]) : store.restoreUser(ids[step.who]),
        );
      }
      for (const name of PEOPLE) {
        const row = await withStore((store) => store.getUser(ids[name]));
        expect(row._tag === "Some" && row.value.password_hash).toBe(passwords[name]);
      }
    }
  },
});
