// `GET /api/export` and `POST /api/import`: the archive of shared/archive.ts over HTTP.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import type { Store } from "@/server/storage/store";
import type { ExportQuery } from "@/server/storage/transfer";
import {
  ARCHIVE_FORMAT,
  ARCHIVE_VERSION,
  type ExportArchive,
  type ImportLimits,
  parseArchive,
} from "@/shared/archive";

import { openapi } from "./docs/openapi";
import {
  authorOf,
  json,
  readListQuery,
  refuse,
  type Request,
  requireKnownType,
  searchParams,
} from "./http";

/** A true-or-false parameter, `fallback` when absent; anything else is a mistake. */
const readFlag = (p: URLSearchParams, name: string, fallback: boolean) =>
  Effect.suspend(() => {
    const value = p.get(name);
    if (value === null) return Effect.succeed(fallback);
    if (value === "true" || value === "false") return Effect.succeed(value === "true");
    return Effect.fail(refuse("invalidParam", 400, `${name} must be true or false`));
  });

/** The archive of what `query` matches, as of now: what the export downloads and a backup keeps. */
export const buildArchive = (
  store: Store["Service"],
  query: ExportQuery,
  options: { history: boolean; deleted?: boolean },
) =>
  Effect.gen(function* () {
    const archive: ExportArchive = {
      format: ARCHIVE_FORMAT,
      version: ARCHIVE_VERSION,
      exported_at: new Date(yield* Clock.currentTimeMillis).toISOString(),
      source: { app_version: openapi.info.version },
      ...(yield* store.exportData(query, options)),
    };
    return archive;
  });

/** Every note the list's filters match (not a page of them), as a download. */
export const exportArchive = (store: Store["Service"], req: Request) =>
  Effect.gen(function* () {
    const p = searchParams(req);
    const { limit: _, offset: __, ...query } = yield* readListQuery(p);
    // `history=false` leaves the revisions out; `deleted=true` puts the trash in.
    const archive = yield* buildArchive(store, query, {
      history: yield* readFlag(p, "history", true),
      deleted: yield* readFlag(p, "deleted", false),
    });
    return HttpServerResponse.jsonUnsafe(archive, {
      headers: {
        "content-disposition": `attachment; filename="pad-export-${archive.exported_at.slice(0, 10)}.json"`,
        "cache-control": "no-store",
      },
    });
  });

/** What a client may ask before importing: the versions this server reads, and the most it takes. */
export const importLimits = (maxBytes: number) =>
  json({
    formats: Array.from({ length: ARCHIVE_VERSION }, (_, i) => i + 1),
    max_bytes: maxBytes,
  } satisfies ImportLimits);

const tooLarge = (maxBytes: number) =>
  refuse(
    "payloadTooLarge",
    413,
    `The import is larger than this server accepts (${maxBytes} bytes)`,
  );

/**
 * Reads the archive sent, whole, and imports it as the request's author. The size is checked
 * from the declared length before the body is read, and again on what was read, since the
 * declared one can be missing (chunked) or wrong.
 */
export const importArchive = (store: Store["Service"], req: Request, maxBytes: number) =>
  Effect.gen(function* () {
    yield* requireKnownType(req, ["application/json"]);
    if (Number(req.headers["content-length"]) > maxBytes) return yield* tooLarge(maxBytes);
    const text = yield* Effect.orDie(req.text);
    if (new TextEncoder().encode(text).length > maxBytes) return yield* tooLarge(maxBytes);
    const data: unknown = yield* Effect.try({
      try: () => JSON.parse(text),
      catch: () => refuse("invalidJson", 400),
    });
    const parsed = parseArchive(data);
    if (!parsed.ok)
      return yield* refuse(
        parsed.code,
        parsed.code === "unsupportedFormat" ? 422 : 400,
        parsed.message,
      );
    return json(yield* store.importArchive(parsed.archive, authorOf(req)));
  });
