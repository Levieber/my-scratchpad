// How a credential's limit is stored, so that no code ever reads a limited one as unlimited.
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { GivenLimit, type TokenLimit } from "@/modules/access/domain/schemas";
import type { Scope } from "@/modules/access/domain/scopes";

const readLimit = Schema.decodeUnknownOption(Schema.fromJsonString(GivenLimit));

/** What a stored credential reaches: nothing, when its limit is of a kind this code doesn't know. */
export const reachOf = (row: { scopes: string; limit: string | null }) => {
  const limit = row.limit === null ? null : Option.getOrUndefined(readLimit(row.limit));
  return limit === undefined
    ? { scopes: [], limit: null }
    : { scopes: JSON.parse(row.scopes) as Scope[], limit };
};

export const rawLimit = (limit: TokenLimit | null) => limit && JSON.stringify(limit);

const limitedHash = (hash: string) => `limited:${hash}`;

/**
 * A secret's hash as it is stored. A limited credential's is marked, so code that doesn't know of
 * limits, as after a rollback, looks for the plain hash and finds none.
 */
export const storedHash = (hash: string, limited: boolean) => (limited ? limitedHash(hash) : hash);

/** Every form a secret's hash may be stored in, to find it by. */
export const hashForms = (hash: string) => [hash, limitedHash(hash)];
