// Users, roles, invites, and token scope clamping stated as laws over the real SQLite Store:
// generated command histories check invariants (every state), transitions (before -> cmd -> after),
// and reachable branches (`states` / `constructed` / `PROPERTY_STATS=1`) without duplicating server
// logic in a separate modeling library.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as fc from "fast-check";

import { Store } from "@/app/storage/store";
import { InviteId } from "@/modules/access/domain/schemas";
import {
  ADMIN_SCOPES,
  intersectScopes,
  outranks,
  type Scope,
} from "@/modules/access/domain/scopes";
import { ADMIN_ROLE_ID, DEFAULT_OWNER_ID, MEMBER_ROLE_ID } from "@/modules/access/storage/users";

type RoleKind = "admin" | "member" | "helper";
type InviteSlot = "inv-1" | "inv-2" | "inv-3";
type Username = "alice" | "ALICE" | "bob" | "charlie";

type Op =
  | {
      type: "issue";
      slot: InviteSlot;
      actor: "owner" | "first-member";
      target: RoleKind;
      ttlMs: number;
    }
  | { type: "accept"; slot: InviteSlot; username: Username }
  | { type: "revoke"; slot: InviteSlot; actor: "owner" | "first-member" }
  | { type: "remove"; target: "owner" | "last-created" }
  | { type: "advance"; ms: number }
  | { type: "issue-token"; owner: "owner" | "first-member" };

type AccessState =
  | "issued"
  | "accepted"
  | "rejected-reuse"
  | "rejected-expired"
  | "rejected-revoked"
  | "rejected-duplicate-username"
  | "rejected-duplicate-username-soft-deleted"
  | "rejected-rank"
  | "rejected-last-admin"
  | "removed-non-last-admin"
  | "removed-member"
  | "token-scopes-clamped";

const ROLE_POSITION: Record<RoleKind, number> = { admin: 100, helper: 50, member: 10 };
const BASE_TIME = "2026-12-20T12:00:00.000Z";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const opArb: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      type: fc.constant("issue" as const),
      slot: fc.constantFrom<InviteSlot>("inv-1", "inv-2"),
      actor: fc.constantFrom<"owner" | "first-member">("owner", "owner", "first-member"),
      target: fc.constantFrom<RoleKind>("member", "helper", "admin"),
      ttlMs: fc.constantFrom(HOUR, DAY),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      type: fc.constant("accept" as const),
      slot: fc.constantFrom<InviteSlot>("inv-1", "inv-2"),
      username: fc.constantFrom<Username>("alice", "ALICE", "bob", "charlie"),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      type: fc.constant("revoke" as const),
      slot: fc.constantFrom<InviteSlot>("inv-1", "inv-2"),
      actor: fc.constantFrom<"owner" | "first-member">("owner", "first-member"),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      type: fc.constant("remove" as const),
      target: fc.constantFrom<"owner" | "last-created">("owner", "last-created"),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      type: fc.constant("advance" as const),
      ms: fc.constantFrom(HOUR, 2 * DAY),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      type: fc.constant("issue-token" as const),
      owner: fc.constantFrom<"owner" | "first-member">("owner", "first-member"),
    }),
  },
);

law<Op[], void, AccessState>("access: invite lifecycle, rank, last-admin, and scope clamping", {
  statement:
    "An invite is issued/revoked only by a strictly higher rank and accepted at most once before expiry; usernames stay reserved case-insensitively across soft deletes; the last active admin cannot be removed; soft-deleted users lose role lookup; and issued token scopes never exceed their owner's current role scopes.",
  authority:
    "src/modules/access/server/users.ts, src/modules/access/server/account.ts, src/modules/access/storage/invites.ts, src/modules/access/storage/users.ts, src/modules/access/domain/scopes.ts",
  limits:
    "Single-process SQLite store via testStore(); exercises the same outranks/intersectScopes guards used by routes, not HTTP rate limiting or concurrent connections.",
  inputs: fc.array(opArb, { maxLength: 14 }),
  runs: 25,
  states: [
    "issued",
    "accepted",
    "rejected-reuse",
    "rejected-expired",
    "rejected-revoked",
    "rejected-duplicate-username",
    "rejected-duplicate-username-soft-deleted",
    "rejected-rank",
    "rejected-last-admin",
    "removed-non-last-admin",
    "removed-member",
    "token-scopes-clamped",
  ],
  constructed: [
    {
      name: "reusing an accepted invite is rejected with InviteExpired",
      enters: ["issued", "accepted", "rejected-reuse"],
      input: [
        { type: "issue", slot: "inv-1", actor: "owner", target: "member", ttlMs: DAY },
        { type: "accept", slot: "inv-1", username: "alice" },
        { type: "accept", slot: "inv-1", username: "bob" },
      ],
    },
    {
      name: "accepting an expired invite is rejected with InviteExpired",
      enters: ["issued", "rejected-expired"],
      input: [
        { type: "issue", slot: "inv-1", actor: "owner", target: "member", ttlMs: HOUR },
        { type: "advance", ms: 2 * DAY },
        { type: "accept", slot: "inv-1", username: "alice" },
      ],
    },
    {
      name: "accepting a revoked invite is rejected with InviteNotFound",
      enters: ["issued", "rejected-revoked"],
      input: [
        { type: "issue", slot: "inv-1", actor: "owner", target: "member", ttlMs: DAY },
        { type: "revoke", slot: "inv-1", actor: "owner" },
        { type: "accept", slot: "inv-1", username: "alice" },
      ],
    },
    {
      name: "duplicate username is rejected case-insensitively across active and soft-deleted users",
      enters: [
        "issued",
        "accepted",
        "rejected-duplicate-username",
        "removed-member",
        "rejected-duplicate-username-soft-deleted",
      ],
      input: [
        { type: "issue", slot: "inv-1", actor: "owner", target: "member", ttlMs: DAY },
        { type: "accept", slot: "inv-1", username: "alice" },
        { type: "issue", slot: "inv-2", actor: "owner", target: "member", ttlMs: DAY },
        { type: "accept", slot: "inv-2", username: "ALICE" },
        { type: "remove", target: "last-created" },
        { type: "accept", slot: "inv-2", username: "ALICE" },
      ],
    },
    {
      name: "inviting or revoking at equal or higher rank is rejected",
      enters: ["issued", "rejected-rank"],
      input: [
        { type: "issue", slot: "inv-1", actor: "owner", target: "admin", ttlMs: DAY },
        { type: "issue", slot: "inv-2", actor: "owner", target: "helper", ttlMs: DAY },
        { type: "revoke", slot: "inv-2", actor: "first-member" },
      ],
    },
    {
      name: "last admin cannot be removed, while removing one of two admins succeeds",
      enters: ["rejected-last-admin", "removed-non-last-admin"],
      input: [
        { type: "remove", target: "owner" },
        { type: "remove", target: "last-created" },
      ],
    },
    {
      name: "member token requesting admin scopes is clamped to member role scopes",
      enters: ["token-scopes-clamped"],
      input: [{ type: "issue-token", owner: "first-member" }],
    },
  ],
  check: async (ops, reach) => {
    const fixture = await testStore(BASE_TIME);
    try {
      const { run, advance } = fixture;
      const runStore = <A, E>(fn: (s: Store["Service"]) => Effect.Effect<A, E>) =>
        run(Effect.flatMap(Store, fn));

      const helperRole = await runStore((s) =>
        s.createRole({
          name: "Helper",
          position: ROLE_POSITION.helper,
          scopes: ["notes:read:self"],
        }),
      );
      const roleIds: Record<RoleKind, string> = {
        admin: ADMIN_ROLE_ID,
        helper: helperRole.id,
        member: MEMBER_ROLE_ID,
      };
      const firstMember = await runStore((s) => s.createUser("First Member", MEMBER_ROLE_ID));
      const secondAdmin = await runStore((s) => s.createUser("Second Admin", ADMIN_ROLE_ID));

      type SlotState =
        | { status: "empty" }
        | { status: "issued"; id: string; tokenHash: string; rolePos: number; expiresAtMs: number }
        | { status: "used"; id: string; tokenHash: string; rolePos: number }
        | { status: "revoked"; id: string; tokenHash: string; rolePos: number };

      const slots: Record<InviteSlot, SlotState> = {
        "inv-1": { status: "empty" },
        "inv-2": { status: "empty" },
        "inv-3": { status: "empty" },
      };
      const removedIds: string[] = [];
      let lastCreatedId: string | null = secondAdmin.id;
      let tokenSeq = 0;
      let nowMs = Date.parse(BASE_TIME);
      const activeUsernames = new Set<string>();
      const reservedUsernames = new Set<string>();

      const actorIdOf = (actor: "owner" | "first-member") =>
        actor === "owner" ? DEFAULT_OWNER_ID : firstMember.id;

      const checkInvariants = async () => {
        const users = await runStore((s) => s.users);
        const admins = users.filter((u) => u.role_id === ADMIN_ROLE_ID);
        expect(admins.length).toBeGreaterThanOrEqual(1);

        // Deleted users have no active role lookup.
        for (const id of removedIds) {
          const role = await runStore((s) => s.roleOf(id));
          expect(Option.isNone(role)).toBe(true);
        }

        // Issued tokens never exceed their owner's current role scopes after clamping.
        for (const userId of [DEFAULT_OWNER_ID, firstMember.id]) {
          const role = await runStore((s) => s.roleOf(userId));
          if (Option.isNone(role)) continue;
          const allowed = new Set<Scope>(role.value.scopes);
          const tokens = await runStore((s) => s.forUser(userId).tokens);
          for (const token of tokens) {
            for (const scope of intersectScopes(token.scopes, role.value.scopes)) {
              expect(allowed.has(scope)).toBe(true);
            }
          }
        }
      };

      await checkInvariants();

      for (const op of ops) {
        if (op.type === "advance") {
          await advance(op.ms);
          nowMs += op.ms;
          continue;
        }

        if (op.type === "issue") {
          const actorId = actorIdOf(op.actor);
          const actorRole = await runStore((s) => s.roleOf(actorId));
          if (Option.isNone(actorRole)) continue;
          const targetPos = ROLE_POSITION[op.target];
          if (!outranks(actorRole.value.position, targetPos)) {
            reach("rejected-rank");
            continue;
          }
          const tokenHash = `hash-${op.slot}-${++tokenSeq}`;
          const expiresAtMs = nowMs + op.ttlMs;
          const created = await runStore((s) =>
            s.createInvite({
              token_hash: tokenHash,
              role_id: roleIds[op.target],
              created_by: actorId,
              expires_at: new Date(expiresAtMs).toISOString(),
            }),
          );
          expect(outranks(actorRole.value.position, created.role_position)).toBe(true);
          slots[op.slot] = {
            status: "issued",
            id: created.id,
            tokenHash,
            rolePos: targetPos,
            expiresAtMs,
          };
          reach("issued");
        } else if (op.type === "accept") {
          const slot = slots[op.slot];
          if (slot.status === "empty") continue;
          const beforeUsers = await runStore((s) => s.users);
          const outcome = await runStore((s) =>
            Effect.result(
              s.acceptInvite(slot.tokenHash, {
                username: op.username,
                name: op.username,
                passwordHash: "hash",
              }),
            ),
          );
          const afterUsers = await runStore((s) => s.users);
          const lower = op.username.toLowerCase();

          if (slot.status === "used") {
            expect(outcome._tag).toBe("Failure");
            if (outcome._tag === "Failure") expect(outcome.failure._tag).toBe("InviteExpired");
            expect(afterUsers.length).toBe(beforeUsers.length);
            reach("rejected-reuse");
          } else if (slot.status === "revoked") {
            expect(outcome._tag).toBe("Failure");
            if (outcome._tag === "Failure") expect(outcome.failure._tag).toBe("InviteNotFound");
            expect(afterUsers.length).toBe(beforeUsers.length);
            reach("rejected-revoked");
          } else if (nowMs >= slot.expiresAtMs) {
            expect(outcome._tag).toBe("Failure");
            if (outcome._tag === "Failure") expect(outcome.failure._tag).toBe("InviteExpired");
            expect(afterUsers.length).toBe(beforeUsers.length);
            reach("rejected-expired");
          } else if (reservedUsernames.has(lower)) {
            expect(outcome._tag).toBe("Failure");
            if (outcome._tag === "Failure") expect(outcome.failure._tag).toBe("UsernameTaken");
            expect(afterUsers.length).toBe(beforeUsers.length);
            reach(
              activeUsernames.has(lower)
                ? "rejected-duplicate-username"
                : "rejected-duplicate-username-soft-deleted",
            );
          } else {
            expect(outcome._tag).toBe("Success");
            if (outcome._tag === "Success") {
              lastCreatedId = outcome.success.id;
              activeUsernames.add(lower);
              reservedUsernames.add(lower);
              slots[op.slot] = {
                status: "used",
                id: slot.id,
                tokenHash: slot.tokenHash,
                rolePos: slot.rolePos,
              };
              expect(afterUsers.length).toBe(beforeUsers.length + 1);
              reach("accepted");
            }
          }
        } else if (op.type === "revoke") {
          const slot = slots[op.slot];
          if (slot.status === "empty") continue;
          const actorRole = await runStore((s) => s.roleOf(actorIdOf(op.actor)));
          if (Option.isNone(actorRole)) continue;
          if (!outranks(actorRole.value.position, slot.rolePos)) {
            reach("rejected-rank");
            continue;
          }
          const outcome = await runStore((s) =>
            Effect.result(s.revokeInvite(InviteId.make(slot.id))),
          );
          if (slot.status === "issued") {
            expect(outcome._tag).toBe("Success");
            slots[op.slot] = {
              status: "revoked",
              id: slot.id,
              tokenHash: slot.tokenHash,
              rolePos: slot.rolePos,
            };
          } else {
            expect(outcome._tag).toBe("Failure");
            if (outcome._tag === "Failure") expect(outcome.failure._tag).toBe("InviteNotFound");
          }
        } else if (op.type === "remove") {
          const targetId: string | null = op.target === "owner" ? DEFAULT_OWNER_ID : lastCreatedId;
          if (!targetId) continue;
          const beforeUsers = await runStore((s) => s.users);
          const beforeAdmins = beforeUsers.filter((u) => u.role_id === ADMIN_ROLE_ID).length;
          const target = beforeUsers.find((u) => u.id === targetId);
          const outcome = await runStore((s) => Effect.result(s.removeUser(targetId)));
          const afterUsers = await runStore((s) => s.users);

          if (!target) {
            expect(outcome._tag).toBe("Failure");
            if (outcome._tag === "Failure") expect(outcome.failure._tag).toBe("UserNotFound");
          } else if (target.role_id === ADMIN_ROLE_ID && beforeAdmins <= 1) {
            expect(outcome._tag).toBe("Failure");
            if (outcome._tag === "Failure") expect(outcome.failure._tag).toBe("LastAdmin");
            expect(afterUsers.length).toBe(beforeUsers.length);
            reach("rejected-last-admin");
          } else {
            expect(outcome._tag).toBe("Success");
            removedIds.push(targetId);
            if (target.username) activeUsernames.delete(target.username.toLowerCase());
            if (targetId === lastCreatedId) lastCreatedId = null;
            reach(target.role_id === ADMIN_ROLE_ID ? "removed-non-last-admin" : "removed-member");
          }
        } else if (op.type === "issue-token") {
          const ownerId = actorIdOf(op.owner);
          const role = await runStore((s) => s.roleOf(ownerId));
          if (Option.isNone(role)) continue;
          await runStore((s) =>
            s.createToken({
              owner_id: ownerId,
              name: `tok-${++tokenSeq}`,
              token_hash: `tok-hash-${tokenSeq}`,
              scopes: [...ADMIN_SCOPES],
              author: null,
              caller: null,
              allowed_clients: [],
              expires_at: null,
              limit: null,
            }),
          );
          const effective = intersectScopes(ADMIN_SCOPES, role.value.scopes);
          if (effective.length < ADMIN_SCOPES.length) reach("token-scopes-clamped");
        }

        await checkInvariants();
      }
    } finally {
      await fixture.dispose();
    }
  },
});
