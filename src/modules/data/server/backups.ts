// Backups: the export archive (data/domain/archive.ts), the file `pad export` writes, put in a bucket on
// a schedule and pruned by a set rule. The archive rather than the database file, so a backup is
// the one contract every deployment reads: it restores with `pad import` into any of them, whatever
// it stores in, and outlives a change of database. How to restore one: the documentation page `backups`.
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import type { Store } from "@/app/storage/store";
import type { ExportArchive } from "@/modules/data/domain/archive";
import {
  ALL_KEPT_DAYS,
  type Backup,
  type BackupRunResult,
  DAILY_KEPT_DAYS,
} from "@/modules/data/domain/backups";
import { type Bucket, BucketError, callBucket } from "@/shared/server/bucket";
import { job } from "@/shared/server/jobs";

import { buildArchive } from "./transfer";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How often a backup is taken: often enough that a bad deploy or a wrong delete costs hours. */
export const BACKUP_EVERY = 6 * HOUR;
/** Minimum gap between manual triggers so repeated calls cannot hammer the bucket. */
export const BACKUP_COOLDOWN_MS = 60 * 1000;
/** After a failed backup, the next try: soon, but not in a loop against a bucket that is down. */
const RETRY_AFTER = 15 * 60 * 1000;

/** No backup is kept longer, but for the newest of each account. */
export const BACKUPS_KEPT = 396 * DAY;

/** The rule `prunable` applies, in words, for `GET /api/backups` and the docs. */
export const KEEP_RULE = `every backup for ${ALL_KEPT_DAYS} days, the newest of each day for ${DAILY_KEPT_DAYS} days, and the newest of each month for 13 months`;

/** Where backups go in the bucket; `files/` is the notes' files (files/server/file-routes.ts). */
export const PREFIX = "backups/";

/** A manual backup is already running or was run inside the cooldown window. */
export class BackupCooldown extends Data.TaggedError("BackupCooldown")<{
  retryAfterSeconds: number;
}> {}

export type { Backup };

// The time and owning user id are in the name, so the listing alone orders and prunes them per
// user on any S3 server: an object's own date is whenever it was last copied.
const USER_NAME =
  /^pad-([A-Za-z0-9_-]+)-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.json\.gz$/;

export const backupName = (takenAt: string, userId: string) =>
  `pad-${userId}-${takenAt.replace(/[:.]/g, "-")}.json.gz`;

const parseBackupKey = (name: string) => {
  const m = USER_NAME.exec(name);
  if (!m) return undefined;
  return {
    name,
    group: m[1]!,
    taken_at: `${m[2]}T${m[3]}:${m[4]}:${m[5]}.${m[6]}Z`,
  };
};

/** Whose backup it is. */
export const ownerOfBackup = ({ name }: Backup) => parseBackupKey(name)?.group;

/** Every per-user backup in the bucket, newest first. */
export const listBackups = (bucket: Bucket) =>
  Effect.map(
    callBucket(() => bucket.list(PREFIX)),
    (objects) =>
      objects
        .flatMap(({ key, size }): Backup[] => {
          const parsed = parseBackupKey(key.slice(PREFIX.length));
          return parsed ? [{ name: parsed.name, taken_at: parsed.taken_at, bytes: size }] : [];
        })
        .toSorted((a, b) => b.taken_at.localeCompare(a.taken_at)),
  );

/** The backups in the bucket for one user, newest first. */
export const listUserBackups = (bucket: Bucket, userId: string) =>
  Effect.map(
    callBucket(() => bucket.list(PREFIX)),
    (objects) =>
      objects
        .flatMap(({ key, size }): Backup[] => {
          const parsed = parseBackupKey(key.slice(PREFIX.length));
          return parsed && parsed.group === userId
            ? [{ name: parsed.name, taken_at: parsed.taken_at, bytes: size }]
            : [];
        })
        .toSorted((a, b) => b.taken_at.localeCompare(a.taken_at)),
  );

/** One user's backup archive, or undefined when missing or owned by another user. */
export const readUserBackup = (bucket: Bucket, userId: string, name: string) => {
  const parsed = parseBackupKey(name);
  return parsed && parsed.group === userId
    ? callBucket(() => bucket.read(PREFIX + name))
    : Effect.succeed(undefined);
};

/** Which of `ids` a backup of the account lists as its files, reading as few as it can. */
export const filesInBackups = (
  bucket: Bucket,
  backups: readonly Backup[],
  userId: string,
  ids: readonly string[],
) =>
  Effect.gen(function* () {
    const found = new Set<string>();
    for (const { name } of backups.filter((b) => ownerOfBackup(b) === userId)) {
      if (ids.every((id) => found.has(id))) break;
      const data = yield* callBucket(() => bucket.read(PREFIX + name));
      if (!data) continue;
      // One that can't be read throws: what it lists is unknown, which isn't nothing.
      const archive = JSON.parse(
        new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(data))),
      ) as Partial<ExportArchive>;
      for (const { id } of archive.files ?? []) found.add(id);
    }
    return found;
  });

/**
 * The backups to delete at `now` (newest first, as listed): all but every backup of the last 7
 * days, the newest of each day for 60 days and of each month for 13 months, and always the newest
 * of all, so a clock gone wrong never empties the bucket.
 */
export const prunable = (backups: readonly Backup[], now: number) => {
  const keep = new Set<string>(backups.slice(0, 1).map((b) => b.name));
  const newestOfEach = (period: (iso: string) => string, within: number) => {
    const seen = new Set<string>();
    for (const b of backups) {
      if (now - Date.parse(b.taken_at) > within || seen.has(period(b.taken_at))) continue;
      seen.add(period(b.taken_at));
      keep.add(b.name);
    }
  };
  for (const b of backups)
    if (now - Date.parse(b.taken_at) <= ALL_KEPT_DAYS * DAY) keep.add(b.name);
  newestOfEach((iso) => iso.slice(0, 10), DAILY_KEPT_DAYS * DAY);
  newestOfEach((iso) => iso.slice(0, 7), BACKUPS_KEPT);
  return backups.filter((b) => !keep.has(b.name));
};

const backupUser = (store: Store["Service"], bucket: Bucket, userId: string) =>
  Effect.gen(function* () {
    const archive = yield* buildArchive(
      store.forUser(userId),
      {},
      { history: true, deleted: true },
    );
    const data = Bun.gzipSync(JSON.stringify(archive));
    const name = backupName(archive.exported_at, userId);
    yield* callBucket(() => bucket.write(PREFIX + name, data, "application/gzip"));
    return { name, taken_at: archive.exported_at, bytes: data.byteLength } satisfies Backup;
  });

/**
 * Writes a backup now (`backups/pad-<user_id>-<ts>.json.gz`: notes with history, views, pins and
 * trash) for every user, or those `wanted`. One that fails doesn't cost the others theirs: the
 * failure is told once all were tried.
 */
export const takeBackup = (
  store: Store["Service"],
  bucket: Bucket,
  wanted: (userId: string) => boolean = () => true,
) =>
  Effect.gen(function* () {
    const users = (yield* store.users).filter(({ id }) => wanted(id));
    const tries = yield* Effect.forEach(users, ({ id }) =>
      Effect.exit(backupUser(store, bucket, id)),
    );
    const failed = tries.find(Exit.isFailure);
    if (failed) return yield* Effect.failCause(failed.cause);
    return tries.filter(Exit.isSuccess).map(({ value }) => value);
  });

/** Runs a full snapshot and prunes stale files, returning only aggregate stats. */
export const runBackup = (
  store: Store["Service"],
  bucket: Bucket,
  wanted?: (userId: string) => boolean,
) =>
  Effect.gen(function* () {
    const written = yield* takeBackup(store, bucket, wanted);
    const pruned = yield* prune(bucket);
    const now = yield* Clock.currentTimeMillis;
    const bytes = written.reduce((sum, item) => sum + item.bytes, 0);
    return {
      taken_at: written[0]?.taken_at ?? new Date(now).toISOString(),
      count: written.length,
      bytes,
      pruned: pruned.length,
    } satisfies BackupRunResult;
  });

/** Guards manual backups with single-flight execution and a short cooldown. */
export const createBackupTrigger = (
  store: Store["Service"],
  bucket: Bucket,
  cooldownMs = BACKUP_COOLDOWN_MS,
) => {
  let inFlight = false;
  let lastRunAt: number | undefined;
  return () =>
    Effect.gen(function* () {
      if (inFlight)
        return yield* new BackupCooldown({
          retryAfterSeconds: Math.max(1, Math.ceil(cooldownMs / 1000)),
        });
      const now = yield* Clock.currentTimeMillis;
      if (lastRunAt !== undefined && now - lastRunAt < cooldownMs)
        return yield* new BackupCooldown({
          retryAfterSeconds: Math.max(1, Math.ceil((cooldownMs - (now - lastRunAt)) / 1000)),
        });
      inFlight = true;
      return yield* runBackup(store, bucket).pipe(
        Effect.tap(() => Effect.sync(() => (lastRunAt = now))),
        Effect.ensuring(Effect.sync(() => (inFlight = false))),
      );
    });
};

/** Deletes what the rule no longer keeps, per user group so one user never prunes another's. */
export const prune = (bucket: Bucket) =>
  Effect.gen(function* () {
    const all = yield* listBackups(bucket);
    const now = yield* Clock.currentTimeMillis;
    const byGroup = new Map<string, Backup[]>();
    for (const b of all) {
      const parsed = parseBackupKey(b.name);
      if (!parsed) continue;
      const list = byGroup.get(parsed.group);
      if (list) list.push(b);
      else byGroup.set(parsed.group, [b]);
    }
    const gone: Backup[] = [];
    for (const groupBackups of byGroup.values()) gone.push(...prunable(groupBackups, now));
    for (const b of gone) yield* callBucket(() => bucket.remove(PREFIX + b.name));
    return gone.map((b) => b.name);
  });

/**
 * Deletes every per-user backup belonging to `userId` (`backups/pad-<user_id>-<ts>.json.gz`),
 * never touching any other user's backups.
 */
export const deleteUserBackups = (bucket: Bucket, userId: string) =>
  Effect.gen(function* () {
    const objects = yield* callBucket(() => bucket.list(PREFIX));
    const mine = objects.filter(
      ({ key }) => parseBackupKey(key.slice(PREFIX.length))?.group === userId,
    );
    for (const obj of mine) yield* callBucket(() => bucket.remove(obj.key));
    return mine.length;
  });

/** Drains queued backup deletions for removed/purged users so transient bucket failures retry. */
export const drainBackupDeletions = (store: Store["Service"], bucket: Bucket) =>
  Effect.gen(function* () {
    const pending = yield* store.pendingBackupDeletions;
    let removed = 0;
    for (const userId of pending) {
      removed += yield* deleteUserBackups(bucket, userId);
      yield* store.clearBackupDeletion(userId);
    }
    return removed;
  });

/**
 * Takes a user's backup whenever their newest is `BACKUP_EVERY` old, at start too, then prunes;
 * forever. Timed from the bucket rather than from the start, so redeploys neither skip nor pile
 * them up, and per user, so one left out by a failure or a stop is due at once. Whatever fails is
 * logged and tried again in a while: the server goes on serving either way.
 */
export const backupLoop = (store: Store["Service"], bucket: Bucket) =>
  Effect.gen(function* () {
    // A bucket that can't be read is a backup that isn't taken; one that can is no run yet.
    const taken = yield* job(
      "backup",
      Effect.gen(function* () {
        const deleted = yield* drainBackupDeletions(store, bucket);
        if (deleted > 0)
          yield* Effect.log("departed user backups deleted").pipe(
            Effect.annotateLogs({ objects: deleted }),
          );
        return yield* listBackups(bucket);
      }),
      { quiet: true },
    );
    const now = yield* Clock.currentTimeMillis;
    const dueAt = (userId: string) => {
      const newest = taken.find(({ name }) => parseBackupKey(name)?.group === userId);
      return newest ? Date.parse(newest.taken_at) + BACKUP_EVERY : now;
    };
    const users = yield* store.users;
    const next = Math.min(now + BACKUP_EVERY, ...users.map(({ id }) => dueAt(id)));
    if (next > now) yield* Effect.sleep(next - now);
    // Those due soon after go along, so users whose backups are moments apart share a run.
    const result = yield* job(
      "backup",
      runBackup(store, bucket, (userId) => dueAt(userId) <= next + RETRY_AFTER),
    );
    yield* Effect.log("backup taken").pipe(
      Effect.annotateLogs({ count: result.count, bytes: result.bytes, pruned: result.pruned }),
    );
  }).pipe(
    // Any failure, not only the bucket's: one that got past here would end the backups for good.
    Effect.catchCause((cause) => {
      const error = Cause.squash(cause);
      return Effect.logError(
        "backup failed",
        error instanceof BucketError ? error.cause : error,
      ).pipe(Effect.andThen(Effect.sleep(RETRY_AFTER)));
    }),
    Effect.forever,
  );
