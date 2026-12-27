// What the server listens on and stores into. Tokens are Redacted, so logging a config never
// prints them.
import { join } from "node:path";

import * as Config from "effect/Config";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { DEFAULT_MAX_IMPORT_BYTES } from "@/modules/data/domain/archive";
import { DEFAULT_FILE_LIMITS } from "@/modules/files/domain/files";
import { isTimeZone } from "@/modules/properties/domain/properties";
import type { BucketConfig } from "@/shared/server/bucket";

import { bindHost, optional, port, publicOrigin, xdg } from "./env";
import { oauthRedirects } from "./oauth";

// An S3 bucket (shared/server/bucket.ts): none without `<prefix>_BUCKET`, and with it the rest is
// required, so a half-set one stops startup instead of failing at the first use.
const bucketFrom = (prefix: "PAD_BACKUP" | "PAD_FILE") =>
  Config.flatMap(optional(`${prefix}_BUCKET`), (bucket) =>
    Option.isNone(bucket)
      ? Config.succeed(Option.none<BucketConfig>())
      : Config.all({
          bucket: Config.succeed(bucket.value),
          endpoint: Config.String(`${prefix}_ENDPOINT`),
          accessKeyId: Config.String(`${prefix}_ACCESS_KEY_ID`),
          secretAccessKey: Config.Redacted(`${prefix}_SECRET_ACCESS_KEY`),
          region: Config.String(`${prefix}_REGION`).pipe(Config.withDefault("auto")),
          urlStyle: Config.Literals(["virtual", "path"], `${prefix}_URL_STYLE`).pipe(
            Config.withDefault("virtual" as const),
          ),
        }).pipe(Config.map((config): Option.Option<BucketConfig> => Option.some(config))),
  );

// Files go beside the backups unless they have a bucket of their own, which then takes none of the
// other's settings: a key is never sent to another provider.
const buckets = Config.all({ backups: bucketFrom("PAD_BACKUP"), own: bucketFrom("PAD_FILE") }).pipe(
  Config.map(({ backups, own }) => ({ backups, files: Option.orElse(own, () => backups) })),
);

const TimeZone = Schema.String.pipe(
  Schema.check(
    Schema.makeFilter(
      (zone) => isTimeZone(zone) || "must be an IANA time zone, like America/Sao_Paulo",
    ),
  ),
);

/** Whether this runs for real; read alone too, to log a failure to read the rest. */
export const production = Config.map(
  optional("NODE_ENV"),
  (env) => Option.getOrNull(env) === "production",
);

export const ServerConfig = Config.all({
  host: bindHost,
  port,
  db: Config.all([optional("PAD_DB"), xdg("XDG_DATA_HOME", ".local/share")]).pipe(
    Config.map(([db, data]) => Option.getOrElse(db, () => join(data, "scratchpad", "pad.db"))),
  ),
  // Optional override for first-run owner setup; generated and logged once on boot when unset.
  setupToken: Config.map(optional("PAD_SETUP_TOKEN"), Option.map(Redacted.make)),
  // The most one import (POST /api/import) may send; clients read it from GET /api/import.
  maxImportBytes: Config.Int("PAD_MAX_IMPORT_BYTES").pipe(
    Config.withDefault(DEFAULT_MAX_IMPORT_BYTES),
  ),
  // The most one uploaded file, and an account's files together, may hold; GET /api/files says both.
  fileLimits: Config.all({
    maxBytes: Config.Int("PAD_MAX_FILE_BYTES").pipe(
      Config.withDefault(DEFAULT_FILE_LIMITS.maxBytes),
    ),
    quotaBytes: Config.Int("PAD_FILE_QUOTA_BYTES").pipe(
      Config.withDefault(DEFAULT_FILE_LIMITS.quotaBytes),
    ),
  }),
  // Where people reach this server, for the share links it hands out; unset, a link is on the
  // address its request came to, which behind a proxy may not be one anyone else can open.
  publicUrl: publicOrigin("PAD_PUBLIC_URL"),
  // The zone a recurring note's day is read in when its own `tz:` names none (IANA, e.g.
  // America/Sao_Paulo); a name Intl doesn't know stops startup instead of shifting every schedule.
  timeZone: Config.schema(Schema.Union([Schema.Literal(""), TimeZone]), "PAD_TZ").pipe(
    Config.withDefault(""),
    Config.map((zone) => zone || "UTC"),
  ),
  // The exact redirect URIs an app signed in with OAuth may be sent back to, besides loopback.
  oauthRedirects,
  // Trust Cloudflare's CF-Connecting-IP header for rate limiting only when explicitly behind it.
  trustCfProxy: Config.map(optional("PAD_TRUST_CF_PROXY"), (v) => {
    const raw = Option.getOrUndefined(v)?.trim().toLowerCase();
    return raw === "1" || raw === "true";
  }),
  buckets,
  // The server this one replaces, whose bucket it takes over (shared/server/bucket-owner.ts).
  replacesServer: optional("PAD_REPLACES_SERVER"),
  production,
});
