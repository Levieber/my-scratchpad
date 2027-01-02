// A list of notes the app keeps, as the server has it once a write landed. The outbox forgets the
// write at that moment, so whatever list adds what waits needs it here, until it is read again.
import {
  asLanded,
  type Search,
  settledSearch,
  withPagesMade,
} from "@/modules/offline/ui/helpers/found";
import { type NamedId, withLinking } from "@/modules/offline/ui/helpers/linking";
import { withSettled, withSettledUnder } from "@/modules/offline/ui/helpers/pending";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import type { Note } from "@/shared/domain/domain";

export type Here = {
  search: (
    q: string,
    space: string | null,
    more: { zone: unknown; sort?: string | undefined; limit?: number; records: boolean },
  ) => Search;
  read: (id: string) => Note | undefined;
  named: (title: string) => NamedId | undefined;
};

/** The kinds of list, as their keys name them (app/ui/helpers/queries.ts). */
export const SETTLED = [
  "list",
  "children",
  "link-choices",
  "link-search",
  "pages",
  "backlinks",
] as const;

const textOf = (part: unknown) => (typeof part === "string" ? part : undefined);

/** `notes`, read under `key`, once `outcome` landed. */
export function settledRead(
  notes: Note[],
  key: readonly unknown[],
  outcome: Outcome,
  here: Here,
): Note[] {
  const [, , kind, asked] = key;
  const of = textOf(asked) ?? "";
  const plain = { zone: undefined, records: false };
  switch (kind as (typeof SETTLED)[number]) {
    case "list": {
      const [, , , , limit, space, zone, sort, records] = key;
      const more = { zone, sort: textOf(sort), records: records === "records" };
      const search = here.search(of, textOf(space) ?? null, { ...more, limit: Number(limit) });
      return settledSearch(notes, outcome, search);
    }
    case "children":
      return withSettledUnder(notes, of, outcome);
    case "link-choices":
      return settledSearch(notes, outcome, here.search(of, null, plain));
    case "link-search":
      return settledSearch(notes, outcome, here.search(of, textOf(key[4]) ?? null, plain));
    case "pages": {
      const settled = withSettled(notes, outcome, false);
      return withPagesMade(settled, asLanded(outcome), here.search(of, null, plain));
    }
    case "backlinks": {
      const settled = withSettled(notes, outcome, false);
      const target = here.read(of);
      if (!target) return settled;
      return withLinking(settled, target, asLanded(outcome), here.named(target.title));
    }
    default:
      return notes;
  }
}
