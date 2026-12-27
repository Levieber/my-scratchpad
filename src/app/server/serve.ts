import * as BunHttpServer from "@effect/platform-bun/BunHttpServer";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import type * as Runtime from "effect/Runtime";
import * as Schedule from "effect/Schedule";

import { Store } from "@/app/storage/store";
import { production, ServerConfig } from "@/config/server";
import { erasureCutoff } from "@/modules/access/domain/users";
import { mintOpaqueToken } from "@/modules/access/server/auth";
import { backupLoop } from "@/modules/data/server/backups";
import type { FileLimits } from "@/modules/files/domain/files";
import { cleanUpFiles } from "@/modules/files/server/clean-up";
import { linkPreview } from "@/modules/sharing/server/shares";
import { COMPILED } from "@/shared/domain/build";
import { type Buckets, s3Bucket } from "@/shared/server/bucket";
import { claimBucket, ownedBucket, serverId } from "@/shared/server/bucket-owner";
import { job } from "@/shared/server/jobs";
import { logsLayer, requestLogging } from "@/shared/server/observability";

import { defaultBodyLimitMiddleware } from "./http";
import { embeddedPwa, pagesOf } from "./pages";
import { routes } from "./routes";
import { securityHeadersMiddleware } from "./security-headers";

type ServerOptions = {
  /** Whether account auth is required (always true in `serve()`; false only in internal tests). */
  auth?: boolean | undefined;
  /** Token accepted by POST /api/auth/setup while no user has credentials yet. */
  setupToken?: Redacted.Redacted | undefined;
  hostname?: string | undefined;
  port?: number | undefined;
  development?: boolean | undefined;
  /** The folder of a built PWA to serve (pwa-build.ts); without it, Bun bundles it on demand. */
  prebuilt?: string | undefined;
  /** The most bytes one import may send; see DEFAULT_MAX_IMPORT_BYTES. */
  maxImportBytes?: number | undefined;
  /** The origin share links are on; without it, the one each request came to. */
  publicUrl?: string | undefined;
  /** Where backups and files are; without it there are no backups and nothing can be uploaded. */
  buckets?: Buckets | undefined;
  /** The most one file, and an account's files together, may hold; see DEFAULT_FILE_LIMITS. */
  fileLimits?: FileLimits | undefined;
  /** The zone a recurring note's day is read in when it names none (PAD_TZ); UTC without it. */
  timeZone?: string | undefined;
  /** Where an app signed in with OAuth may be sent back to, besides loopback (PAD_OAUTH_REDIRECTS). */
  oauthRedirects?: readonly string[] | undefined;
  /** Trust Cloudflare's CF-Connecting-IP header for rate limiting (`PAD_TRUST_CF_PROXY`). */
  trustCfProxy?: boolean | undefined;
  /**
   * More routes for the same router, from the composition root: the server itself imports no client,
   * so the remote MCP server (a client of this API) is mounted here by src/services.ts. They are
   * built once the server is bound, so they may ask it for its address.
   */
  extraRoutes?:
    | Layer.Layer<never, never, HttpRouter.HttpRouter | HttpServer.HttpServer>
    | undefined;
};

/** The API and PWA served by Bun, on whatever Store is provided. Port 0 picks a free one. */
export const serverLayer = ({
  auth = true,
  setupToken,
  hostname = "127.0.0.1",
  port = 0,
  development = false,
  prebuilt,
  maxImportBytes,
  publicUrl,
  buckets,
  fileLimits,
  timeZone,
  oauthRedirects,
  trustCfProxy = false,
  extraRoutes = Layer.empty,
}: ServerOptions) => {
  return Layer.unwrap(
    Effect.gen(function* () {
      const store = yield* Store;
      const run = Effect.runPromiseWith(yield* Effect.context());
      // The page is worth having without its preview, whatever went wrong with it.
      const previewOf = (token: string) =>
        run(
          linkPreview(store, token).pipe(
            Effect.catchCause((cause) =>
              Effect.as(Effect.logError("no link preview", cause), null),
            ),
          ),
        );
      const pages = pagesOf(development, prebuilt, { token: auth, publicUrl }, previewOf);
      return HttpRouter.serve(
        Layer.merge(
          routes(
            auth,
            maxImportBytes,
            publicUrl,
            buckets,
            timeZone,
            pages.missing,
            oauthRedirects,
            setupToken,
            trustCfProxy,
            fileLimits,
          ),
          Layer.mergeAll(
            defaultBodyLimitMiddleware,
            requestLogging,
            securityHeadersMiddleware(publicUrl),
            extraRoutes,
          ),
        ),
        {
          disableLogger: true,
          disableListenLog: true,
        },
      ).pipe(
        Layer.provideMerge(
          BunHttpServer.layer({
            hostname,
            port,
            // Served by Bun itself, ahead of the Effect router: Bun bundles the HTML import on the
            // fly in development (with HMR, and browser console logs streamed to the terminal), and
            // on the first request otherwise, unless the app was built ahead of time. Every page's
            // address serves it, so a reload or a bookmark opens that page, under the CSP (pages.ts).
            routes: pages.routes,
            development: development && { hmr: true, console: true },
          }),
        ),
      );
    }),
  );
};

/** For how many accounts a job failed, from whether it went well for each. */
const failed = (went: readonly boolean[]) => went.filter((ok) => !ok).length;

const configuredLogs = Layer.unwrap(Effect.map(production, logsLayer));

/**
 * The exit code of `bun src/server.ts`. A signal (SIGTERM from a redeploy, SIGINT) interrupts the
 * main fiber and `main` never succeeds on its own, so an interrupt-only exit is the requested
 * shutdown and exits 0: a non-zero code is what Railway's and systemd's on-failure restart policies
 * report as a crash.
 */
export const teardown: Runtime.Teardown = (exit, onExit) => {
  onExit(Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause) ? 0 : 1);
};

/**
 * A server with its end logged like everything before it: a setting it can't read or a database it
 * can't open is a line the platform indexes too. Effect's own report of a failure comes after the
 * logger is gone, so what runs this turns it off (commands.ts).
 */
export const logged = <A, E>(server: Effect.Effect<A, E>) =>
  server.pipe(
    Effect.onExit((exit) =>
      Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)
        ? Effect.log("server stopped")
        : Effect.logError("server failed", exit.cause),
    ),
    Effect.provide(configuredLogs),
  );

/** `pad serve` and `bun src/server.ts`: the server on the configured address and database. */
export const serve = (extraRoutes?: ServerOptions["extraRoutes"]) =>
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    // In production only: development keeps Bun's dev server and its HMR. An executable carries the
    // PWA built already (scripts/builds.ts), so skipping pwa-build.ts lets AOT drop its disk paths.
    const prebuilt =
      !COMPILED && config.production && !embeddedPwa
        ? yield* Effect.flatMap(
            Effect.promise(() => import("./pwa-build")),
            (m) => m.buildPwa,
          )
        : undefined;
    if (config.production)
      yield* embeddedPwa
        ? Effect.log("PWA built into the executable")
        : prebuilt
          ? Effect.log("PWA built ahead of time")
          : Effect.logWarning("PWA not prebuilt: Bun will bundle it on the first request");
    // Before the database is opened, so a server that must not run on this bucket changes nothing.
    const [backupBucket, fileBucket] = yield* Effect.forEach(
      [config.buckets.backups, config.buckets.files],
      Effect.fnUntraced(function* (settings) {
        if (Option.isNone(settings)) return undefined;
        const owned = ownedBucket(s3Bucket(settings.value), {
          name: settings.value.bucket,
          id: yield* Effect.sync(() => serverId(config.db)),
          replaces: Option.getOrUndefined(config.replacesServer)?.trim(),
        });
        yield* claimBucket(owned);
        return owned.bucket;
      }),
      // Together, so that one that is down delays the start once.
      { concurrency: "unbounded" },
    );
    const buckets = { backups: backupBucket, files: fileBucket };
    // Beside the server for as long as it runs; it logs its own failures and never ends it.
    const backups = backupBucket
      ? Layer.effectDiscard(
          Effect.gen(function* () {
            yield* Effect.forkScoped(backupLoop(yield* Store, backupBucket));
          }),
        )
      : Layer.empty;
    // Empties what has been in the trash past its days, per user: at start, then every hour.
    const trash = Layer.effectDiscard(
      Effect.gen(function* () {
        const store = yield* Store;
        const sweep = Effect.flatMap(store.users, (users) =>
          Effect.forEach(users, (user) =>
            store.forUser(user.id).purgeExpired.pipe(
              Effect.tap(({ notes, views }) =>
                notes || views
                  ? Effect.log("trash emptied").pipe(
                      Effect.annotateLogs({ user: user.id, notes, views }),
                    )
                  : Effect.void,
              ),
              Effect.as(true),
              Effect.catchCause((cause) =>
                Effect.logError("emptying the trash failed", cause).pipe(
                  Effect.annotateLogs({ user: user.id }),
                  Effect.as(false),
                ),
              ),
            ),
          ),
        ).pipe(
          Effect.tap(
            Effect.flatMap(
              Effect.sync(() => erasureCutoff(Date.now())),
              (cutoff) =>
                store
                  .purgeExpiredUsers(cutoff)
                  .pipe(
                    Effect.tap((purged) =>
                      purged > 0
                        ? Effect.log("removed users purged").pipe(Effect.annotateLogs({ purged }))
                        : Effect.void,
                    ),
                  ),
            ),
          ),
          (sweeping) => job("trash", sweeping, { failed }),
          Effect.catchCause((cause) => Effect.logError("emptying the trash failed", cause)),
        );
        // After the trash, whose notes may have been the last to mention a file.
        const files = fileBucket
          ? job("files", cleanUpFiles(store, fileBucket, backupBucket), { failed }).pipe(
              Effect.catchCause((cause) => Effect.logError("cleaning up files failed", cause)),
            )
          : Effect.void;
        yield* Effect.forkScoped(
          Effect.repeat(Effect.andThen(sweep, files), Schedule.spaced("1 hour")),
        );
      }),
    );
    // Makes the recurring notes that have come due, per user: at start, then every hour.
    const recurring = Layer.effectDiscard(
      Effect.gen(function* () {
        const store = yield* Store;
        const due = Effect.flatMap(store.users, (users) =>
          Effect.forEach(users, (user) =>
            store
              .forUser(user.id)
              .runRecurring(config.timeZone)
              .pipe(
                Effect.tap((made) =>
                  made.length
                    ? Effect.log("recurring notes made").pipe(
                        Effect.annotateLogs({ user: user.id, notes: made.length }),
                      )
                    : Effect.void,
                ),
                Effect.as(true),
                Effect.catchCause((cause) =>
                  Effect.logError("making recurring notes failed", cause).pipe(
                    Effect.annotateLogs({ user: user.id }),
                    Effect.as(false),
                  ),
                ),
              ),
          ),
        ).pipe(
          (making) => job("recurring", making, { failed }),
          Effect.catchCause((cause) => Effect.logError("making recurring notes failed", cause)),
        );
        yield* Effect.forkScoped(Effect.repeat(due, Schedule.spaced("1 hour")));
      }),
    );
    const configuredSetup = Option.getOrUndefined(config.setupToken);
    // Opening the database runs the migrations it hasn't had.
    const storeLayer = Layer.effectContext(job("migrations", Layer.build(Store.layer(config.db))));
    const live = Layer.unwrap(
      Effect.gen(function* () {
        const store = yield* Store;
        let setupToken = configuredSetup;
        if (!setupToken && (yield* store.needsSetup)) {
          const generated = mintOpaqueToken();
          setupToken = Redacted.make(generated);
          yield* Effect.logWarning(
            `First-run setup token (use once to create admin): ${generated}`,
          );
        }
        return serverLayer({
          auth: true,
          setupToken,
          hostname: config.host,
          port: config.port,
          development: !config.production,
          prebuilt,
          maxImportBytes: config.maxImportBytes,
          publicUrl: Option.getOrUndefined(config.publicUrl),
          buckets,
          fileLimits: config.fileLimits,
          timeZone: config.timeZone,
          oauthRedirects: config.oauthRedirects,
          trustCfProxy: config.trustCfProxy,
          extraRoutes,
        });
      }),
    ).pipe(
      Layer.merge(backups),
      Layer.merge(trash),
      Layer.merge(recurring),
      Layer.provide(storeLayer),
    );
    return yield* Layer.launch(
      Layer.effectDiscard(
        HttpServer.addressFormattedWith((url) =>
          Effect.log(
            `scratchpad listening on ${url} (db: ${config.db}${backupBucket ? ", backups on" : ""}${fileBucket ? ", files on" : ""})`,
          ),
        ),
      ).pipe(Layer.provideMerge(live)),
    );
  }).pipe(Effect.provide(configuredLogs));

/** `bun src/server.ts`: the API and the PWA alone. */
export const main = serve();
