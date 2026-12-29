// `GET /api/notes/{id}/properties/{name}/history`, and the same rows for a shared page.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import { readLimit, readTimeZone, together, refuse } from "@/app/server/http";
import type { UserStoreShape } from "@/app/storage/store";
import { dayRange, propertyName } from "@/modules/properties/domain/properties";
import {
  HISTORY_LIMITS,
  HISTORY_ORDERS,
  type HistoryOrder,
  propertyChanges,
  selectChanges,
} from "@/modules/properties/domain/property-history";
import { type RuleName, ruled } from "@/shared/domain/rules";
import { dayIn } from "@/shared/domain/time-zone";

export type HistoryQuery = {
  /** The property that dates a row. */
  date?: string | undefined;
  /** As asked: a day or a named range. */
  since?: string | undefined;
  until?: string | undefined;
  author?: string | undefined;
  order: HistoryOrder;
  limit: number;
  timeZone: string;
};

const invalid = (rule: RuleName, ...params: string[]) =>
  refuse("invalidParam", 400, ruled(rule, ...params));

const readName = (given: string, param: string) => {
  const name = propertyName(given);
  return name ? Effect.succeed(name) : Effect.fail(invalid("propertyParam", param));
};

export const readHistory = (name: string, params: URLSearchParams) =>
  Effect.gen(function* () {
    const date = params.get("date");
    const given = params.get("order") ?? "desc";
    const known = HISTORY_ORDERS.find((o) => o === given);
    const now = yield* Clock.currentTimeMillis;
    // Which days a range is depends on the zone, but not whether it is one.
    const day = (key: "since" | "until") => {
      const text = params.get(key) ?? undefined;
      return text === undefined || dayRange(text, dayIn("UTC", now))
        ? Effect.succeed(text)
        : Effect.fail(invalid("historyDay", key));
    };
    const { name: property, ...read } = yield* together({
      name: readName(name, "name"),
      date: date === null ? Effect.undefined : readName(date, "date"),
      tz: readTimeZone(params),
      order: known ? Effect.succeed(known) : Effect.fail(invalid("historyOrder")),
      limit: readLimit(params, HISTORY_LIMITS.default),
      since: day("since"),
      until: day("until"),
    });
    const query: HistoryQuery = {
      ...(read.date !== undefined && { date: read.date }),
      since: read.since,
      until: read.until,
      author: params.get("author")?.trim() || undefined,
      order: read.order,
      limit: Math.min(read.limit, HISTORY_LIMITS.most),
      timeZone: read.tz,
    };
    const today = dayIn(read.tz, now);
    return { property, query, today };
  });

/** Every change of a live note's property, and those `query` shows. */
export const propertyHistory = (
  store: UserStoreShape,
  id: string,
  property: string,
  query: HistoryQuery,
  today: string,
) =>
  Effect.map(store.tagHistory(id), (revisions) => {
    const changes = propertyChanges(revisions, property, {
      dateProperty: query.date,
      timeZone: query.timeZone,
    });
    const rows = selectChanges(changes, {
      since: query.since && dayRange(query.since, today)?.[0],
      until: query.until && dayRange(query.until, today)?.[1],
      author: query.author,
      order: query.order,
      limit: query.limit,
    });
    return { changes, rows };
  });
