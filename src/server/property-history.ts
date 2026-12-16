// `GET /api/notes/{id}/properties/{name}/history`, and the same rows for a shared page.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { Store } from "@/server/storage/store";
import { dayIn, dayRange } from "@/shared/properties";
import {
  HISTORY_LIMITS,
  HISTORY_ORDERS,
  type HistoryOrder,
  propertyChanges,
  selectChanges,
} from "@/shared/property-history";

import { readTimeZone, refuse } from "./http";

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

const invalid = (detail: string) => refuse("invalidParam", 400, detail);

/** A property's name as tags hold it: lowercase, without the `:` that ends it. */
const readName = (given: string, param: string) => {
  const name = given.trim().toLowerCase();
  return name && !name.includes(":")
    ? Effect.succeed(name)
    : Effect.fail(invalid(`${param} must be a property's name, without ":"`));
};

export const readHistory = (name: string, params: URLSearchParams) =>
  Effect.gen(function* () {
    const property = yield* readName(name, "name");
    const date = params.get("date");
    const timeZone = yield* readTimeZone(params);
    const given = params.get("order") ?? "desc";
    const order = HISTORY_ORDERS.find((o) => o === given);
    if (!order) return yield* invalid("order must be desc or asc");
    const limit = Number(params.get("limit") ?? HISTORY_LIMITS.default);
    if (!Number.isInteger(limit) || limit < 1)
      return yield* invalid("limit must be a positive whole number");
    const query: HistoryQuery = {
      ...(date !== null && { date: yield* readName(date, "date") }),
      since: params.get("since") ?? undefined,
      until: params.get("until") ?? undefined,
      author: params.get("author")?.trim() || undefined,
      order,
      limit: Math.min(limit, HISTORY_LIMITS.most),
      timeZone,
    };
    const today = dayIn(timeZone, yield* Clock.currentTimeMillis);
    for (const key of ["since", "until"] as const)
      if (query[key] !== undefined && !dayRange(query[key], today))
        return yield* invalid(`${key} must be YYYY-MM-DD or a range such as this-year`);
    return { property, query, today };
  });

/** Every change of a live note's property, and those `query` shows. */
export const propertyHistory = (
  store: Store["Service"],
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
