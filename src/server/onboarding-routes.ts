// The endpoints of an account's first steps.
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import { starterNotes } from "@/server/starter/notes";
import { UserStore } from "@/server/storage/store";

import { json, readDocsLang, searchParams } from "./http";
import type { Resource } from "./resource";

export const onboardingRoutes = (resource: Resource) => [
  resource("/api/onboarding/starter", "notes:write:self", {
    POST: Effect.gen(function* () {
      const store = yield* UserStore;
      const params = searchParams(yield* HttpServerRequest.HttpServerRequest);
      return json(yield* store.addStarterNotes(starterNotes(yield* readDocsLang(params))));
    }),
  }),
];
