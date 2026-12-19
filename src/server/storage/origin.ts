// Where the writes of a request come from (shared/author.ts Origin). Held by the fiber rather than
// passed beside the author through every write: what records a write reads it in one place, so a new
// kind of write can't leave it out.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

import type { Origin } from "@/shared/author";

const NOWHERE: Origin = { client: null, caller: null };

/** Set by the API from the request's credential; nothing is known of a write made without it. */
export const WritingFrom = Context.Reference<Origin>("pad/storage/WritingFrom", {
  defaultValue: () => NOWHERE,
});

/** For what the server itself writes, even when a request set it off. */
export const byServer = Effect.provideService(WritingFrom, NOWHERE);
