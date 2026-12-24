// The endpoints of an account's first steps.
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import {
  type OnboardingPatch,
  REPORTED_STEPS,
  type ReportedStep,
} from "@/modules/docs/domain/onboarding";
import { isObject } from "@/modules/views/domain/layouts";
import { starterNotes } from "@/server/starter/notes";
import { UserStore } from "@/server/storage/store";
import { ruled } from "@/shared/domain/rules";

import { json, readDocsLang, readJson, refuse, searchParams } from "./http";
import { polledUser, type Resource } from "./resource";

const isReported = (step: unknown): step is ReportedStep =>
  REPORTED_STEPS.some((known) => known === step);

const readPatch = Effect.gen(function* () {
  const body = yield* readJson(yield* HttpServerRequest.HttpServerRequest);
  const { dismissed, done } = isObject(body) ? body : {};
  if (dismissed === undefined && done === undefined)
    return yield* refuse("invalidBody", 400, ruled("onboardingEmpty"));
  if (dismissed !== undefined && typeof dismissed !== "boolean")
    return yield* refuse("invalidBody", 400, ruled("notBoolean", "dismissed"));
  if (done !== undefined && !(Array.isArray(done) && done.every(isReported)))
    return yield* refuse("invalidBody", 400, ruled("onboardingDone"));
  return {
    ...(dismissed !== undefined && { dismissed }),
    ...(done !== undefined && { done }),
  } satisfies OnboardingPatch;
});

export const onboardingRoutes = (resource: Resource) => [
  resource(
    "/api/onboarding",
    { GET: "notes:read:self", PATCH: "notes:write:self" },
    {
      GET: polledUser((store) => store.onboarding),
      PATCH: Effect.gen(function* () {
        const store = yield* UserStore;
        return json(yield* store.updateOnboarding(yield* readPatch));
      }),
    },
  ),

  resource("/api/onboarding/starter", "notes:write:self", {
    POST: Effect.gen(function* () {
      const store = yield* UserStore;
      const params = searchParams(yield* HttpServerRequest.HttpServerRequest);
      return json(yield* store.addStarterNotes(starterNotes(yield* readDocsLang(params))));
    }),
  }),
];
