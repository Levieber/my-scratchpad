// What a token may be given (src/modules/access/domain/tokens.ts) as a law, against a model that
// tries every scope and every moment rather than comparing.
import { law } from "@test/laws";
import * as fc from "fast-check";

import type { Scope } from "@/modules/access/domain/scopes";
import { tokenRefusal } from "@/modules/access/domain/tokens";

const SCOPES: readonly Scope[] = ["notes:read:self", "notes:write:self", "tokens:manage:self"];
const DAYS = ["2031-01-01", "2031-01-02", "2031-01-03", "2031-01-04"];
const at = (day: string) => `${day}T00:00:00.000Z`;

const reach = fc.record({
  scopes: fc.subarray([...SCOPES]),
  expiresAt: fc.option(fc.constantFrom(...DAYS).map(at)),
});
type Reach = { scopes: Scope[]; expiresAt: string | null };

const works = ({ scopes, expiresAt }: Reach, scope: Scope, moment: string) =>
  scopes.includes(scope) && (expiresAt === null || moment < expiresAt);

law("a token never does more than what makes it", {
  statement:
    "A token is refused exactly when it holds a scope, or lives at a moment, that what makes it doesn't",
  authority: "docs/http.md, Authentication",
  limits: "That the server passes the scopes and expiry of the request is the API's tokens test.",
  inputs: fc.record({ asked: reach, maker: reach }),
  states: ["allowed", "scope", "outlives"],
  constructed: [
    {
      name: "the same scopes for as long",
      enters: ["allowed"],
      input: {
        asked: { scopes: ["notes:read:self"], expiresAt: at(DAYS[0]!) },
        maker: { scopes: ["notes:read:self"], expiresAt: at(DAYS[0]!) },
      },
    },
    {
      name: "one scope more",
      enters: ["scope"],
      input: {
        asked: { scopes: ["notes:read:self", "notes:write:self"], expiresAt: null },
        maker: { scopes: ["notes:read:self"], expiresAt: null },
      },
    },
    {
      name: "the same scopes, a day longer",
      enters: ["outlives"],
      input: {
        asked: { scopes: ["notes:read:self"], expiresAt: at(DAYS[1]!) },
        maker: { scopes: ["notes:read:self"], expiresAt: at(DAYS[0]!) },
      },
    },
    {
      name: "one that never ends, from one that does",
      enters: ["outlives"],
      input: {
        asked: { scopes: ["notes:read:self"], expiresAt: null },
        maker: { scopes: ["notes:read:self"], expiresAt: at(DAYS[3]!) },
      },
    },
  ],
  run: ({ asked, maker }, reached) => {
    const rule = tokenRefusal(asked, maker)?.rule;
    reached(rule === undefined ? "allowed" : rule === "tokenOutlives" ? "outlives" : "scope");
    return rule;
  },
  model: ({ asked, maker }) => {
    if (asked.scopes.some((scope) => !maker.scopes.includes(scope))) return "tokenScopeNotHeld";
    const moments = [...DAYS, "2099-01-01"].map((day) => `${day}T00:00:00.000Z`);
    const always = { scopes: [...SCOPES] };
    const outlives = moments.some(
      (moment) =>
        works({ ...always, expiresAt: asked.expiresAt }, "notes:read:self", moment) &&
        !works({ ...always, expiresAt: maker.expiresAt }, "notes:read:self", moment),
    );
    return outlives ? "tokenOutlives" : undefined;
  },
});
