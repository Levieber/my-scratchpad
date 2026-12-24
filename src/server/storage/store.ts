import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlError from "effect/sql/SqlError";

import type { UserSummary } from "@/modules/access/domain/users";
import type { StarterText } from "@/modules/docs/domain/onboarding";

import { makeActivity } from "./activity";
import { DatabaseUnavailable } from "./errors";
import { makeInvites } from "./invites";
import { makeNotes } from "./notes";
import { makeOAuth } from "./oauth";
import { makeOnboarding } from "./onboarding";
import { makePins } from "./pins";
import { makeRateLimits } from "./rate-limits";
import { makeRecurring } from "./recurring";
import { makeRevert } from "./revert";
import { makeRevisions } from "./revisions";
import { makeSessions } from "./sessions";
import { findSharedNote, makeShares } from "./shares";
import { makeSpaces } from "./spaces";
import { run } from "./sql";
import { sqlite } from "./sqlite";
import { makeSteps } from "./steps";
import { makeTemplates } from "./templates";
import { makeTokens } from "./tokens";
import { makeTransfer } from "./transfer";
import { makeTrash } from "./trash";
import { makeUsers } from "./users";
import { makeViews } from "./views";

const makeForUser = (
  sql: SqlClient.SqlClient,
  userId: string,
  users: ReturnType<typeof makeUsers>,
  sessions: ReturnType<typeof makeSessions>,
  oauth: ReturnType<typeof makeOAuth>,
  tokens: ReturnType<typeof makeTokens>,
) => {
  const touch = () => users.bumpVersion(userId);
  const activity = makeActivity(sql, userId, touch);
  const { record, ...history } = makeRevisions(sql, userId);
  const steps = makeSteps(sql, userId, touch);
  const notes = makeNotes(sql, userId, record, activity, steps);
  const views = makeViews(sql, userId, activity);
  const templates = makeTemplates(sql, userId);
  const pins = makePins(sql, userId, activity);
  const shares = makeShares(sql, userId, activity);

  return {
    userId,
    ...notes,
    ...history,
    ...views,
    ...pins,
    ...makeSpaces(sql, userId),
    ...makeOnboarding(sql, userId, { notes, steps, touch }),
    ...templates,
    ...makeRecurring(sql, notes, templates),
    ...shares,
    ...makeTransfer(sql, userId, { ...notes, ...views, ...pins, activity }),
    ...makeTrash(sql, userId, activity),
    ...activity.reads,
    ...makeRevert(sql, userId, { activity, notes, history, views, pins, shares }),
    sessions: sessions.sessionsFor(userId),
    revokeSession: (id: string) => sessions.revokeSessionFor(userId, id),
    grants: oauth.grantsFor(userId),
    revokeGrant: (id: string) => oauth.revokeGrantFor(userId, id),
    redirects: oauth.redirectsFor(userId),
    addRedirect: (redirectUri: string) => oauth.addRedirectFor(userId, redirectUri),
    removeRedirect: (id: string) => oauth.removeRedirectFor(userId, id),
    tokens: tokens.tokensFor(userId),
    revokeToken: (id: string) => tokens.revokeTokenFor(userId, id),
    version: users.userVersion(userId),
  };
};

/** Everything scoped to one user. Obtain via `store.forUser(userId)` (or `UserStore` in handlers). */
export type UserStoreShape = ReturnType<typeof makeForUser>;

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const users = makeUsers(sql);
  const invites = makeInvites(sql);
  const rateLimits = makeRateLimits(sql);
  const sessions = makeSessions(sql);
  const oauth = makeOAuth(sql);
  const tokens = makeTokens(sql);
  const cache = new Map<string, UserStoreShape>();

  const forUser = (userId: string): UserStoreShape => {
    const existing = cache.get(userId);
    if (existing) return existing;
    const scoped = makeForUser(sql, userId, users, sessions, oauth, tokens);
    cache.set(userId, scoped);
    return scoped;
  };

  /** The account `made` gives, with the starter notes in it: both are written, or neither. */
  const welcomed = <E>(
    made: Effect.Effect<UserSummary, E>,
    starter: readonly StarterText[],
  ): Effect.Effect<UserSummary, E> =>
    run(
      made.pipe(
        Effect.tap((user) => forUser(user.id).welcome(starter)),
        sql.withTransaction,
      ),
    );

  return {
    ...users,
    ...invites,
    acceptInvite: (
      tokenHash: string,
      input: Parameters<typeof invites.acceptInvite>[1],
      starter: readonly StarterText[] = [],
    ) => welcomed(invites.acceptInvite(tokenHash, input), starter),
    setupOwner: (
      input: Parameters<typeof users.setupOwner>[0],
      starter: readonly StarterText[] = [],
    ) => welcomed(users.setupOwner(input), starter),
    ...rateLimits,
    createSession: sessions.createSession,
    useSession: sessions.useSession,
    endSession: sessions.endSession,
    registerClient: oauth.registerClient,
    oauthClient: oauth.oauthClient,
    createCode: oauth.createCode,
    spendCode: oauth.spendCode,
    createGrant: oauth.createGrant,
    rotateRefresh: oauth.rotateRefresh,
    useAccessToken: oauth.useAccessToken,
    revokeByToken: oauth.revokeByToken,
    redirectsFor: oauth.redirectsFor,
    createToken: tokens.createToken,
    usePersonalToken: tokens.usePersonalToken,
    sharedNote: (token: string) => findSharedNote(sql, token),
    forUser,

    /**
     * Reads a row of the notes table: fails when the file can't be read at all, not just when a
     * query is wrong. The one SQL failure that is an outcome instead of a defect, since the
     * health check exists to report it.
     */
    ping: Effect.catchIf(sql`SELECT 1 FROM notes LIMIT 1`, SqlError.isSqlError, (cause) =>
      Effect.fail(new DatabaseUnavailable({ cause })),
    ).pipe(Effect.asVoid),
  };
});

/** Global database handle: users, auth lookups, public shares, and `forUser(id)`. */
export class Store extends Context.Service<Store, Effect.Success<typeof make>>()("pad/Store") {
  /** On whatever SqlClient is provided; the database must already be migrated. */
  static readonly layerNoDeps = Layer.effect(Store, make);

  /** On a SQLite file (or `:memory:`), migrated before the store is handed out. */
  static readonly layer = (filename: string) =>
    Store.layerNoDeps.pipe(Layer.provideMerge(sqlite(filename)));
}

/** A store bound to the authenticated request's user. Impossible to reach without `userId`. */
export class UserStore extends Context.Service<UserStore, UserStoreShape>()("pad/UserStore") {}
