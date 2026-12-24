import { timeZone } from "@/app/ui/helpers/time-zone";
import { type Computing, NO_COMPUTING, withComputing } from "@/modules/blocks/ui/helpers/computing";
// The addresses of the reads with several parameters: a list of notes, the totals of a search and
// a property's history.
import { timeZoneFor } from "@/modules/search/domain/query";

/** The arguments given, as a query string's: empty ones are left out. */
export const params = (q: Record<string, string | number | boolean | null | undefined>) =>
  new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])));

export type ListArgs = Partial<Record<"q" | "parent" | "space" | "zone" | "sort", string | null>> &
  Partial<Record<"pages" | "records", boolean>> &
  Partial<Record<"limit" | "offset", number>> &
  /** A view's per-note formulas and the inputs they read. */
  Partial<Computing>;

export const listPath = ({ zone, formula, input, this: host, ...q }: ListArgs) =>
  `/api/notes?${withComputing(params({ ...q, tz: zone ?? timeZoneFor(q.q ?? "", timeZone(), formula) }), { formula, input, this: host })}`;

/** Totals as `Name = formula` lines over a search, with the view's formulas and inputs. */
export const totalsPath = (
  q: string,
  space: string | null,
  total: readonly string[],
  group: string | null,
  zone?: string,
  computing: Computing = NO_COMPUTING,
  /** The list's order, which a total over a running formula adds up in. */
  sort?: string,
) =>
  `/api/totals?${withComputing(params({ q, space, group, sort, tz: zone ?? timeZoneFor(q, timeZone(), [...computing.formula, ...total]) }), { ...computing, total })}`;

/** How property `name` of note `id` changed. */
export const historyPath = (
  id: string,
  name: string,
  query: Partial<
    Record<"date" | "since" | "until" | "author" | "order" | "tz", string | undefined>
  > & {
    limit: number;
  },
) => `/api/notes/${id}/properties/${encodeURIComponent(name)}/history?${params(query)}`;
