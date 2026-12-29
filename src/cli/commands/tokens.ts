// Manage personal access tokens (`pad token list|create|revoke`).
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";

import { ids } from "@/cli/flags";
import { doEach, notAnAgents, out, outList, reported, tell, usage } from "@/cli/root";
import { Client } from "@/client/client";
import { type Scope, SCOPE_GROUPS } from "@/modules/access/domain/scopes";
import { isTokenExpiry, TOKEN_EXPIRIES } from "@/modules/access/domain/tokens";

const list = Command.make(
  "list",
  {},
  Effect.fn(function* () {
    yield* notAnAgents("pad token list");
    const rows = yield* (yield* Client).tokens();
    yield* outList(
      rows,
      rows.map(
        (r) =>
          `${r.id}  ${r.name}  [${r.scopes.length} scopes]  expires ${r.expires_at ?? "never"}${r.limit ? `  only #${r.limit.tag}` : ""}${r.last_used_at ? `  last used ${r.last_used_at}` : ""}`,
      ),
      "(no personal access tokens)",
    );
  }, reported),
).pipe(Command.withDescription("List your personal access tokens"));

const CREATES = "Create a personal access token; stdout has only the token, which is shown once";
const scopeLines = SCOPE_GROUPS.map(({ id, scopes }) => `  ${id}: ${scopes.join(", ")}`).join("\n");

const create = Command.make(
  "create",
  {
    name: Flag.String("name").pipe(Flag.withDescription("Name for the token")),
    scopes: Flag.String("scope").pipe(
      Flag.withDescription("What it may do, from the list above (repeat for multiple)"),
      Flag.atLeast(1),
    ),
    author: Flag.String("author").pipe(
      Flag.withDescription("Who writes are attributed to: human or token"),
      Flag.withDefault("token"),
    ),
    client: Flag.String("client").pipe(
      Flag.withDescription("Optional client attribution to bind"),
      Flag.optional,
    ),
    caller: Flag.String("caller").pipe(
      Flag.withDescription("Optional caller attribution to bind"),
      Flag.optional,
    ),
    expires: Flag.String("expires").pipe(
      Flag.withDescription(`Expiry: ${TOKEN_EXPIRIES.join(" | ")}`),
      Flag.withDefault("30d"),
    ),
    tag: Flag.String("tag").pipe(
      Flag.withDescription(
        "Let it read only the notes with this tag, and their files (notes:read:self, files:read:self)",
      ),
      Flag.optional,
    ),
  },
  Effect.fn(function* (a) {
    yield* notAnAgents("pad token create");
    if (a.author !== "human" && a.author !== "token")
      return yield* usage("--author must be 'human' or 'token'.");
    if (!isTokenExpiry(a.expires))
      return yield* usage(`--expires must be one of: ${TOKEN_EXPIRIES.join(", ")}.`);
    const created = yield* (yield* Client).createToken({
      name: a.name,
      scopes: a.scopes as Scope[],
      author: a.author,
      ...(a.client._tag === "Some" && { client: a.client.value }),
      ...(a.caller._tag === "Some" && { caller: a.caller.value }),
      expires_in: a.expires,
      ...(a.tag._tag === "Some" && { limit: { tag: a.tag.value } }),
    });
    yield* out(created, () => created.token);
    yield* tell(
      `Id: ${created.id}\nExpires: ${created.expires_at ?? "never"}${created.limit ? `\nReads only: #${created.limit.tag}` : ""}\nKeep this token now: it is shown only once.`,
    );
    return undefined;
  }, reported),
).pipe(
  Command.withShortDescription(CREATES),
  Command.withDescription(
    `${CREATES}.\n\nThe scopes it can have, no more than your own sign-in's:\n${scopeLines}`,
  ),
  Command.withExamples([
    {
      command:
        "pad token create --name server --scope notes:read:self | ssh server pad login https://notes.example.com --token-stdin",
      description: "Sign in another machine without seeing the token",
    },
  ]),
);

const revoke = Command.make(
  "revoke",
  { ids },
  Effect.fn(function* (a) {
    yield* notAnAgents("pad token revoke");
    const client = yield* Client;
    yield* doEach(a.ids, (id) =>
      Effect.as(client.revokeToken(id), { data: { revoked: id }, line: `Revoked token ${id}` }),
    );
  }, reported),
).pipe(Command.withDescription("Revoke personal access tokens"));

export const token = Command.make("token").pipe(
  Command.withDescription("Manage personal access tokens"),
  Command.withSubcommands([list, create, revoke]),
);
