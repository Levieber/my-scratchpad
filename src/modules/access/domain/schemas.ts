// Invites and access tokens as the API takes and answers them, each field written once: requests are
// checked with these, and the API's description, the stored rows and the clients' types come from
// them. The PWA takes only the types, as it doesn't bundle Effect.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaGetter from "effect/SchemaGetter";

import { normTags } from "@/modules/properties/domain/tags";

import { SCOPES } from "./scopes";
import { TOKEN_EXPIRIES } from "./tokens";

export const TokenId = Schema.String.pipe(Schema.brand("TokenId"));
export type TokenId = typeof TokenId.Type;

export const InviteId = Schema.String.pipe(Schema.brand("InviteId"));
export type InviteId = typeof InviteId.Type;

const Text = Schema.NullOr(Schema.String);

/** Which notes a limited credential reaches: those with this tag, a property's too (`status:published`). */
export const TokenLimit = Schema.Struct({ tag: Schema.NonEmptyString });
export type TokenLimit = typeof TokenLimit.Type;

/**
 * A limit as it is asked for or stored. One with a part this code doesn't know is refused: a struct
 * would drop that part, and read a narrow limit as a wider one.
 */
export const GivenLimit = Schema.Record(Schema.String, Schema.String).pipe(
  Schema.annotate({ description: 'The only notes it reads: {"tag": "status:published"}' }),
  Schema.check(Schema.makeFilter((limit) => Object.keys(limit).every((part) => part === "tag"))),
  Schema.decodeTo(TokenLimit, {
    decode: SchemaGetter.transform((limit) => ({ tag: normTags([limit["tag"] ?? ""])[0] ?? "" })),
    encode: SchemaGetter.transform(({ tag }) => ({ tag })),
  }),
);

export const TokenSummary = Schema.Struct({
  id: TokenId,
  name: Schema.String,
  scopes: Schema.mutable(Schema.Array(Schema.Literals(SCOPES))),
  author: Text,
  client: Text,
  caller: Text,
  expires_at: Text,
  created_at: Schema.String,
  last_used_at: Text,
  limit: Schema.NullOr(TokenLimit),
});
/** A personal access token as `GET /api/tokens` lists it (never carries the secret). */
export type TokenSummary = typeof TokenSummary.Type;

/** Returned once by `POST /api/tokens`. */
export const CreatedToken = Schema.Struct({ ...TokenSummary.fields, token: Schema.String });
export type CreatedToken = typeof CreatedToken.Type;

/** A field that may be left out or null, and is `value` then. */
const or = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.optionalKey(Schema.NullOr(Schema.toEncoded(schema)).annotate({ default: value })).pipe(
    Schema.decodeTo(schema, {
      decode: SchemaGetter.transformOptional((sent: Option.Option<S["Encoded"] | null>) =>
        Option.some(Option.getOrElse(sent, () => null) ?? value),
      ),
      encode: SchemaGetter.passthrough(),
    }),
  );

/** Who a write says it is from: anything but text says nothing. */
const Said = Schema.optionalKey(
  Text.pipe(Schema.catchDecoding(() => Effect.succeed(Option.some(null)))),
);

const Name = Schema.String.pipe(
  Schema.decodeTo(Schema.NonEmptyString, {
    decode: SchemaGetter.transform((name: string) => name.trim().slice(0, 80)),
    encode: SchemaGetter.passthrough(),
  }),
);

const GRANTABLE = SCOPES.filter((scope) => !scope.endsWith(":public"));

/** What `POST /api/tokens` takes. */
export const NewToken = Schema.Struct({
  name: Name,
  scopes: Schema.Array(Schema.Literals(GRANTABLE)).pipe(Schema.check(Schema.isMinLength(1))),
  expires_in: or(Schema.Literals(TOKEN_EXPIRIES), "30d"),
  author: or(Schema.Literals(["human", "token"]), "token"),
  client: Said,
  caller: Said,
  limit: Schema.optionalKey(Schema.NullOr(GivenLimit)),
});
export type CreateTokenInput = typeof NewToken.Encoded;

/** A removed account that can still be restored, as `GET /api/users/removed` lists it. */
export const RemovedUser = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  username: Text,
  role_id: Schema.String,
  role_name: Schema.String,
  role_position: Schema.Finite,
  created_at: Schema.String,
  deleted_at: Schema.String,
  erased_at: Schema.String,
});
export type RemovedUser = typeof RemovedUser.Type;

export const InviteSummary = Schema.Struct({
  id: InviteId,
  role_id: Schema.String,
  role_name: Schema.String,
  role_position: Schema.Finite,
  created_by: Schema.String,
  created_by_name: Schema.String,
  created_at: Schema.String,
  expires_at: Schema.String,
  used_at: Text,
  status: Schema.Literals(["valid", "used", "expired"]),
});
export type InviteSummary = typeof InviteSummary.Type;

/** Returned once by `POST /api/invites`. */
export const CreatedInvite = Schema.Struct({
  ...InviteSummary.fields,
  token: Schema.String,
  url: Schema.String,
});
export type CreatedInvite = typeof CreatedInvite.Type;

const { role_name, expires_at, status } = InviteSummary.fields;
/** What someone who has the link sees of an invite. */
export const InvitePreview = Schema.Struct({ role_name, expires_at, status });
export type InvitePreview = typeof InvitePreview.Type;

/** Returned once by `POST /api/users/{id}/password-reset`. */
export const CreatedReset = Schema.Struct({
  token: Schema.String,
  url: Schema.String,
  expires_at,
});
export type CreatedReset = typeof CreatedReset.Type;

/** A reset link that can still be used, as `GET /api/password-resets` lists it: never its secret. */
export const OpenReset = Schema.Struct({
  user_id: Schema.String,
  name: Schema.String,
  username: Schema.String,
  role_position: Schema.Finite,
  created_by_name: Schema.NullOr(Schema.String).annotate({
    description: "Who made it; null when the server's own command did",
  }),
  created_at: Schema.String,
  expires_at,
});
export type OpenReset = typeof OpenReset.Type;

/** What someone who has the link sees of a password reset. */
export const ResetPreview = Schema.Struct({ username: Schema.String, expires_at, status });
export type ResetPreview = typeof ResetPreview.Type;

/** What `POST /api/password-resets/accept` takes, before what a password may be is checked. */
export const NewPassword = Schema.Struct({ password: Schema.String });

/** What `POST /api/invites` takes. */
export const NewInvite = Schema.Struct({ role_id: Schema.NonEmptyString });

/** Who joins with an invite, before what a username and a password may be is checked. */
export const NewAccount = Schema.Struct({
  username: Schema.String,
  password: Schema.String,
  name: Said,
});
