// The endpoints that move a whole scratchpad: export, import and backups.
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { json, refuse } from "@/app/server/http";
import type { Resource } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import type { BucketError, Buckets } from "@/shared/server/bucket";

import {
  BACKUP_EVERY,
  createBackupTrigger,
  KEEP_RULE,
  listUserBackups,
  readUserBackup,
} from "./backups";
import { exportArchive, importArchive, importLimits } from "./transfer";

// The bucket's own error is for the log; a client learns only that backups can't be reached now.
const bucketDown = (e: BucketError) =>
  Effect.logError("backup bucket unreachable", e.cause).pipe(
    Effect.andThen(Effect.fail(refuse("backupsUnavailable", 502))),
  );

export const dataRoutes = (
  resource: Resource,
  globalStore: Store["Service"],
  maxImportBytes: number,
  fileQuotaBytes: number,
  { backups: bucket, files }: Buckets,
) => {
  const request = HttpServerRequest.HttpServerRequest;
  const triggerBackup = bucket ? createBackupTrigger(globalStore, bucket) : undefined;

  return [
    // A download, so it carries a filename; the notes are all of them, not a page.
    resource("/api/export", "export:read:self", {
      GET: Effect.flatMap(UserStore, (store) =>
        Effect.flatMap(request, (req) => exportArchive(store, req)),
      ),
    }),

    // GET says what a client may send, and that this server imports at all.
    resource("/api/import", "import:write:self", {
      GET: Effect.succeed(importLimits(maxImportBytes)),
      POST: Effect.flatMap(UserStore, (store) =>
        Effect.flatMap(request, (req) =>
          importArchive(store, req, maxImportBytes, fileQuotaBytes, files).pipe(
            Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(maxImportBytes)),
          ),
        ),
      ),
    }),

    // Each user lists and downloads only their own backups; admins can trigger a full snapshot
    // and receive only aggregate counts, never other users' filenames or archives.
    resource(
      "/api/backups",
      { GET: "backups:read:self", POST: "backups:write:all" },
      {
        GET: Effect.gen(function* () {
          const userStore = yield* UserStore;
          const backups = bucket
            ? yield* Effect.catchTag(
                listUserBackups(bucket, userStore.userId),
                "BucketError",
                bucketDown,
              )
            : [];
          return json({
            enabled: bucket !== undefined,
            every_hours: BACKUP_EVERY / 3_600_000,
            keep: KEEP_RULE,
            backups,
          });
        }),
        POST: Effect.gen(function* () {
          if (!triggerBackup) return yield* refuse("backupsDisabled", 503);
          const result = yield* triggerBackup().pipe(
            Effect.catchTag("BackupCooldown", (e) =>
              Effect.fail(
                refuse("tooManyRequests", 429, undefined, {
                  "retry-after": String(e.retryAfterSeconds),
                }),
              ),
            ),
            Effect.catchTag("BucketError", bucketDown),
          );
          return json(result, 201, { "cache-control": "no-store", location: "/api/backups" });
        }),
      },
    ),

    resource("/api/backups/:name", "backups:read:self", {
      GET: Effect.gen(function* () {
        const userStore = yield* UserStore;
        const { name = "" } = yield* HttpRouter.params;
        const data = bucket
          ? yield* Effect.catchTag(
              readUserBackup(bucket, userStore.userId, name),
              "BucketError",
              bucketDown,
            )
          : undefined;
        if (!data) return yield* refuse("backupNotFound", 404);
        return HttpServerResponse.uint8Array(data, {
          contentType: "application/gzip",
          headers: {
            "content-disposition": `attachment; filename="${name}"`,
            "cache-control": "no-store",
          },
        });
      }),
    }),
  ];
};
