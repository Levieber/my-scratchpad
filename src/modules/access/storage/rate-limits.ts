// Database-backed fixed-window rate limiter so auth throttling survives redeploys and restarts.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { run } from "@/shared/storage/sql";

const retryAfter = (resetAt: number, now: number) => Math.max(1, Math.ceil((resetAt - now) / 1000));

export const makeRateLimits = (sql: SqlClient.SqlClient) => {
  const readActive = (key: string, max: number, now: number) =>
    Effect.map(
      sql<{ count: number; reset_at: number }>`
        SELECT count, reset_at FROM rate_limits WHERE key = ${key}`,
      ([row]) =>
        row && row.reset_at > now && row.count >= max ? retryAfter(row.reset_at, now) : undefined,
    );

  const increment = (key: string, windowMs: number, now: number) =>
    Effect.gen(function* () {
      yield* sql`DELETE FROM rate_limits WHERE reset_at <= ${now}`;
      yield* sql`
        INSERT INTO rate_limits ${sql.insert({ key, count: 1, reset_at: now + windowMs })}
        ON CONFLICT(key) DO UPDATE SET count = count + 1`;
    });

  return {
    /**
     * Counts one attempt against every limit, or, when one is used up, counts none and answers the
     * seconds to wait. Checked and counted in one transaction, before the attempt's slow work:
     * counted after it, attempts sent together would all pass the check.
     */
    rateLimitHit: (limits: readonly { key: string; max: number }[], windowMs: number) =>
      run(
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          Effect.gen(function* () {
            for (const { key, max } of limits) {
              const blocked = yield* readActive(key, max, now);
              if (blocked !== undefined) return blocked;
            }
            for (const { key } of limits) yield* increment(key, windowMs, now);
            return undefined;
          }).pipe(sql.withTransaction),
        ),
      ),

    /** Gives back one counted attempt: a success doesn't use up an address others share. */
    rateLimitRefund: (key: string) =>
      run(
        Effect.asVoid(
          sql`UPDATE rate_limits SET count = count - 1 WHERE key = ${key} AND count > 0`,
        ),
      ),

    rateLimitReset: (key: string) =>
      run(Effect.asVoid(sql`DELETE FROM rate_limits WHERE key = ${key}`)),
  };
};
