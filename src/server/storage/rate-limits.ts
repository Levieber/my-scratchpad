// Database-backed fixed-window rate limiter so auth throttling survives redeploys and restarts.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { run } from "./sql";

const retryAfter = (resetAt: number, now: number) => Math.max(1, Math.ceil((resetAt - now) / 1000));

export const makeRateLimits = (sql: SqlClient.SqlClient) => {
  const readActive = (key: string, max: number, now: number) =>
    Effect.map(
      sql<{ count: number; reset_at: number }>`
        SELECT count, reset_at FROM rate_limits WHERE key = ${key}`,
      ([row]) =>
        row && row.reset_at > now && row.count >= max ? retryAfter(row.reset_at, now) : undefined,
    );

  const increment = (key: string, max: number, windowMs: number, now: number) =>
    Effect.gen(function* () {
      yield* sql`DELETE FROM rate_limits WHERE reset_at <= ${now}`;
      const [row] = yield* sql<{ count: number; reset_at: number }>`
        SELECT count, reset_at FROM rate_limits WHERE key = ${key}`;
      if (!row || row.reset_at <= now) {
        const resetAt = now + windowMs;
        yield* sql`INSERT OR REPLACE INTO rate_limits ${sql.insert({
          key,
          count: 1,
          reset_at: resetAt,
        })}`;
        return max <= 1 ? retryAfter(resetAt, now) : undefined;
      }
      const next = row.count + 1;
      yield* sql`UPDATE rate_limits SET count = ${next} WHERE key = ${key}`;
      return next >= max ? retryAfter(row.reset_at, now) : undefined;
    });

  return {
    rateLimitCheck: (key: string, max: number) =>
      run(Effect.flatMap(Clock.currentTimeMillis, (now) => readActive(key, max, now))),

    rateLimitFail: (key: string, max: number, windowMs: number) =>
      run(
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          increment(key, max, windowMs, now).pipe(sql.withTransaction),
        ),
      ),

    rateLimitReset: (key: string) =>
      run(Effect.asVoid(sql`DELETE FROM rate_limits WHERE key = ${key}`)),

    /** Atomic check + increment for one-shot endpoints (setup, invite acceptance). */
    rateLimitHit: (key: string, max: number, windowMs: number) =>
      run(
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          Effect.gen(function* () {
            const blocked = yield* readActive(key, max, now);
            if (blocked !== undefined) return blocked;
            yield* increment(key, max, windowMs, now);
            return undefined;
          }).pipe(sql.withTransaction),
        ),
      ),
  };
};
