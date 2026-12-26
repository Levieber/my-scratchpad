// An app's tokens stated as laws over the real store: generated histories of refreshes, replays,
// revocations and waiting, for several apps of two users at once.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as fc from "fast-check";

import { Store } from "@/app/storage/store";
import { ACCESS_TTL_S, REFRESH_TTL_S } from "@/modules/access/domain/oauth";
import type { Scope } from "@/modules/access/domain/scopes";
import { DEFAULT_OWNER_ID, MEMBER_ROLE_ID } from "@/modules/access/storage/users";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const SCOPES: Scope[] = ["notes:read:self"];

type App = 0 | 1;
type User = 0 | 1;

type Op =
  | { type: "approve"; app: App; user: User }
  /** `back`: 0 is the refresh token the grant holds, 1 the one it was traded for, and so on. */
  | { type: "refresh"; grant: number; back: number }
  | { type: "refresh-as-other-app"; grant: number }
  | { type: "app-revokes"; grant: number; with: "access" | "refresh"; as: "itself" | "another" }
  | { type: "user-revokes"; grant: number; as: "owner" | "another" }
  | { type: "advance"; ms: number };

type State =
  | "rotated"
  | "replayed"
  | "refresh-expired"
  | "access-expired"
  | "refused-other-app"
  | "app-revoked"
  | "app-refused"
  | "user-revoked"
  | "user-refused";

const grant = fc.constantFrom(0, 0, 1, 1, 2);
const approval = fc.record({
  type: fc.constant("approve" as const),
  app: fc.constantFrom<App>(0, 1),
  user: fc.constantFrom<User>(0, 1),
});
const op: fc.Arbitrary<Op> = fc.oneof(
  { weight: 1, arbitrary: approval },
  {
    weight: 8,
    arbitrary: fc.record({
      type: fc.constant("refresh" as const),
      grant,
      back: fc.constantFrom(0, 0, 0, 0, 1, 2),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ type: fc.constant("refresh-as-other-app" as const), grant }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      type: fc.constant("app-revokes" as const),
      grant,
      with: fc.constantFrom("access" as const, "refresh" as const),
      as: fc.constantFrom("itself" as const, "another" as const),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      type: fc.constant("user-revokes" as const),
      grant,
      as: fc.constantFrom("owner" as const, "another" as const),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      type: fc.constant("advance" as const),
      ms: fc.constantFrom(MINUTE, MINUTE, ACCESS_TTL_S * 1000, 16 * DAY, REFRESH_TTL_S * 1000),
    }),
  },
);

const approve: Op = { type: "approve", app: 0, user: 0 };
const refresh: Op = { type: "refresh", grant: 0, back: 0 };

/** `swept`: expired, and removed by an approval since. */
type Token = { hash: string; expires: number; swept?: boolean };
/** What the test holds a grant to be: every token it was ever given, the latest last. */
type Grant = {
  id: string;
  app: App;
  user: User;
  ended: boolean;
  access: Token[];
  refresh: Token[];
};

law<Op[], void, State>("oauth: refresh rotation and replay", {
  statement:
    "A grant's latest access token is the only one that works, and only until it expires or the grant ends; each refresh token is traded once, and using it again ends that grant and no other; an app or a user ends only grants of their own.",
  authority: "src/modules/access/storage/oauth.ts; OAuth 2.1, 4.3.1 (refresh token rotation)",
  limits:
    "Drives the store with hashes, one request at a time: PKCE, client secrets and scopes narrowed by a role are the API's (test/modules/access/server/oauth.test.ts).",
  // Two grants to begin with, or most histories would refresh and revoke nothing.
  inputs: fc
    .tuple(approval, approval, fc.array(op, { minLength: 4, maxLength: 16 }))
    .map(([a, b, rest]) => [a, b, ...rest]),
  runs: 12,
  states: [
    "rotated",
    "replayed",
    "refresh-expired",
    "access-expired",
    "refused-other-app",
    "app-revoked",
    "app-refused",
    "user-revoked",
    "user-refused",
  ],
  constructed: [
    {
      name: "replaying a traded refresh token ends its grant, and leaves the same app's other one",
      enters: ["rotated", "replayed"],
      input: [approve, { ...approve, user: 1 }, refresh, { type: "refresh", grant: 0, back: 1 }],
    },
    {
      name: "a refresh token two trades old still ends the grant",
      enters: ["rotated", "replayed"],
      input: [approve, refresh, refresh, { type: "refresh", grant: 0, back: 2 }],
    },
    {
      name: "a refresh token that expired trades for nothing",
      enters: ["refresh-expired", "access-expired"],
      input: [approve, { type: "advance", ms: REFRESH_TTL_S * 1000 }, refresh],
    },
    {
      name: "another app's refresh token is refused and stays good for its own",
      enters: ["refused-other-app", "rotated"],
      input: [approve, { type: "refresh-as-other-app", grant: 0 }, refresh],
    },
    {
      name: "an app revokes itself, and not another",
      enters: ["app-refused", "app-revoked"],
      input: [
        approve,
        { type: "app-revokes", grant: 0, with: "refresh", as: "another" },
        { type: "app-revokes", grant: 0, with: "access", as: "itself" },
      ],
    },
    {
      name: "a user revokes their own app, and not another user's",
      enters: ["user-refused", "user-revoked"],
      input: [
        approve,
        { type: "user-revokes", grant: 0, as: "another" },
        { type: "user-revokes", grant: 0, as: "owner" },
      ],
    },
  ],
  check: async (ops, reach) => {
    const start = "2026-12-20T12:00:00.000Z";
    const fixture = await testStore(start);
    try {
      const store = <A, E>(f: (s: Store["Service"]) => Effect.Effect<A, E>) =>
        fixture.run(Effect.flatMap(Store, f));
      const member = await store((s) => s.createUser("Member", MEMBER_ROLE_ID));
      const users = [DEFAULT_OWNER_ID, member.id] as const;
      const register = (name: string) =>
        store((s) =>
          s.registerClient({
            name,
            redirectUris: ["http://127.0.0.1/callback"],
            authMethod: "none",
            secretHash: null,
          }),
        );
      const apps = [(await register("App 0"))!, (await register("App 1"))!] as const;

      let now = Date.parse(start);
      let minted = 0;
      const grants: Grant[] = [];
      const live = (token: Token | undefined) => token !== undefined && token.expires > now;
      const pair = () => {
        const n = ++minted;
        return {
          access: { hash: `access-${n}`, expires: now + ACCESS_TTL_S * 1000 },
          refresh: { hash: `refresh-${n}`, expires: now + REFRESH_TTL_S * 1000 },
        };
      };
      const rotate = (app: App, held: Token, next: ReturnType<typeof pair>) =>
        store((s) =>
          s.rotateRefresh(
            apps[app],
            held.hash,
            { hash: next.access.hash, ttlS: ACCESS_TTL_S },
            next.refresh.hash,
          ),
        );

      const checkInvariants = async () => {
        for (const g of grants)
          for (const token of g.access) {
            const found = Option.getOrUndefined(await store((s) => s.useAccessToken(token.hash)));
            const works = !g.ended && token === g.access.at(-1) && live(token);
            expect([token.hash, found?.id, found?.owner_id]).toEqual([
              token.hash,
              works ? g.id : undefined,
              works ? users[g.user] : undefined,
            ]);
            if (!g.ended && token === g.access.at(-1) && !works) reach("access-expired");
          }
        for (const user of [0, 1] as const) {
          const listed = await store((s) => s.forUser(users[user]).grants);
          const connected = grants.filter(
            (g) => g.user === user && !g.ended && live(g.refresh.at(-1)),
          );
          expect(listed.map((g) => g.id).toSorted()).toEqual(connected.map((g) => g.id).toSorted());
        }
      };

      for (const step of ops) {
        if (step.type === "advance") {
          await fixture.advance(step.ms);
          now += step.ms;
        } else if (step.type === "approve") {
          // An approval sweeps what expired, and a grant left with no token at all.
          for (const g of grants) {
            for (const token of [...g.access, ...g.refresh]) token.swept ||= !live(token);
            g.ended ||= [...g.access, ...g.refresh].every((token) => token.swept);
          }
          const next = pair();
          const id = await store((s) =>
            s.createGrant(
              apps[step.app],
              {
                scopes: SCOPES,
                as_human: true,
                owner_id: users[step.user],
                author: "human",
                caller: null,
                allowed_clients: [],
                // One app's grants are limited, whose tokens are stored in a form of their own.
                limit: step.app === 1 ? { tag: "blog" } : null,
              },
              { hash: next.access.hash, ttlS: ACCESS_TTL_S },
              next.refresh.hash,
            ),
          );
          grants.push({
            id,
            app: step.app,
            user: step.user,
            ended: false,
            access: [next.access],
            refresh: [next.refresh],
          });
        } else {
          const g = grants[step.grant];
          if (!g) continue;
          const other = g.app === 0 ? 1 : 0;
          if (step.type === "refresh") {
            const held = g.refresh.at(-1 - step.back);
            if (!held) continue;
            const next = pair();
            const outcome = await rotate(g.app, held, next);
            if (g.ended || !live(held)) {
              expect(outcome).toBe("unknown");
              if (!g.ended) reach("refresh-expired");
            } else if (step.back > 0) {
              expect(outcome).toBe("reused");
              g.ended = true;
              reach("replayed");
            } else {
              expect(outcome).toEqual({ owner_id: users[g.user], scopes: SCOPES });
              g.access.push(next.access);
              g.refresh.push(next.refresh);
              reach("rotated");
            }
          } else if (step.type === "refresh-as-other-app") {
            expect(await rotate(other, g.refresh.at(-1)!, pair())).toBe("unknown");
            reach("refused-other-app");
          } else if (step.type === "app-revokes") {
            const token = g[step.with].at(-1)!;
            const app = step.as === "itself" ? g.app : other;
            await store((s) => s.revokeByToken(apps[app], token.hash));
            if (step.as === "another") reach("app-refused");
            else if (!g.ended && !token.swept) {
              g.ended = true;
              reach("app-revoked");
            }
          } else {
            const user = step.as === "owner" ? g.user : g.user === 0 ? 1 : 0;
            const outcome = await store((s) =>
              Effect.result(s.forUser(users[user]).revokeGrant(g.id)),
            );
            if (step.as === "another") {
              expect(outcome._tag).toBe("Failure");
              reach("user-refused");
            } else {
              expect(outcome._tag).toBe(g.ended ? "Failure" : "Success");
              if (!g.ended) reach("user-revoked");
              g.ended = true;
            }
          }
        }
        await checkInvariants();
      }
    } finally {
      await fixture.dispose();
    }
  },
});
