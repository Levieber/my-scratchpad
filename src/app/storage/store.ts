import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlError from "effect/sql/SqlError";

import type { TokenLimit } from "@/modules/access/domain/schemas";
import type { TokenId } from "@/modules/access/domain/schemas";
import type { UserSummary } from "@/modules/access/domain/users";
import { makeInvites } from "@/modules/access/storage/invites";
import { makeOAuth } from "@/modules/access/storage/oauth";
import { makePasswordResets } from "@/modules/access/storage/password-resets";
import { makeRateLimits } from "@/modules/access/storage/rate-limits";
import { makeSessions } from "@/modules/access/storage/sessions";
import { makeTokens } from "@/modules/access/storage/tokens";
import { makeUsers } from "@/modules/access/storage/users";
import { makeActivity } from "@/modules/activity/storage/activity";
import { makeRevert } from "@/modules/activity/storage/revert";
import { makeTransfer } from "@/modules/data/storage/transfer";
import type { StarterText } from "@/modules/docs/domain/onboarding";
import { makeOnboarding } from "@/modules/docs/storage/onboarding";
import { makeSteps } from "@/modules/docs/storage/steps";
import { makeFileCleanUp, makeFileDeletions } from "@/modules/files/storage/clean-up";
import { makeFileUse } from "@/modules/files/storage/file-use";
import { makeFiles } from "@/modules/files/storage/files";
import { makeStrayFiles } from "@/modules/files/storage/strays";
import { makeUploads, makeUploadsUnderWay } from "@/modules/files/storage/uploads";
import { makeNotes } from "@/modules/notes/storage/notes";
import { makePins } from "@/modules/notes/storage/pins";
import { makeRecurring } from "@/modules/notes/storage/recurring";
import { makeRevisions } from "@/modules/notes/storage/revisions";
import { makeSpaces } from "@/modules/notes/storage/spaces";
import { makeTemplates } from "@/modules/notes/storage/templates";
import { makeTrash } from "@/modules/notes/storage/trash";
import { findSharedNote, makeShares } from "@/modules/sharing/storage/shares";
import { makeViews } from "@/modules/views/storage/views";
import { DatabaseUnavailable } from "@/shared/storage/errors";
import { run } from "@/shared/storage/sql";

import { within } from "./limit";
import { sqlite } from "./sqlite";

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
  const files = makeFiles(sql, userId);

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
    ...makeTransfer(sql, userId, { ...notes, ...views, ...pins, ...files, activity }),
    ...makeTrash(sql, userId, activity),
    ...files,
    ...makeFileUse(sql, userId),
    ...makeUploads(sql, userId),
    ...makeFileCleanUp(sql, userId),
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
    revokeToken: (id: TokenId) => tokens.revokeTokenFor(userId, id),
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
    ...makePasswordResets(sql),
    ...makeFileDeletions(sql),
    ...makeStrayFiles(sql),
    ...makeUploadsUnderWay(sql),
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
    /** Runs what answers a limited credential, its reads held to the limit (limit.ts). */
    within:
      (limit: TokenLimit, userId: string) =>
      <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
        within(sql, limit, userId)(effect),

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
