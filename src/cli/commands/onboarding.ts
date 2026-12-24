// The first steps of an account: its checklist and its starter notes.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";

import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import { DOCS_LANGS } from "@/modules/docs/domain/docs";
import type { Onboarding, OnboardingStep } from "@/modules/docs/domain/onboarding";

const lang = Flag.Literals("lang", DOCS_LANGS).pipe(
  Flag.withDescription("The language to write them in"),
  Flag.withDefault("en" as const),
);

const SAYS: Record<OnboardingStep, string> = {
  tick: "Tick a task",
  edit: "Create or edit a note",
  tag: "Add a tag or a property",
  link: "Follow or add a link",
  search: "Search, or open a view",
};

const checklist = ({ steps, dismissed }: Onboarding) =>
  [
    ...steps.map(({ name, done }) => `[${done ? "x" : " "}] ${SAYS[name]}`),
    ...(dismissed ? ["(closed: `pad onboarding reopen` shows it on Home)"] : []),
  ].join("\n");

const setDismissed = (name: string, dismissed: boolean, description: string) =>
  Command.make(
    name,
    {},
    Effect.fn(function* () {
      const now = yield* (yield* Client).updateOnboarding({ dismissed });
      yield* out(now, () => checklist(now));
    }, reported),
  ).pipe(Command.withDescription(description));

export const onboarding = Command.make("onboarding").pipe(
  Command.withDescription("The first steps of an account"),
  Command.withSubcommands([
    Command.make(
      "status",
      {},
      Effect.fn(function* () {
        const now = yield* (yield* Client).onboarding();
        yield* out(now, () => checklist(now));
      }, reported),
    ).pipe(Command.withDescription("Show the checklist: which steps are done")),
    setDismissed("dismiss", true, "Close the checklist on Home"),
    setDismissed("reopen", false, "Show the checklist on Home again, its finished steps kept"),
    Command.make(
      "starter",
      { lang },
      Effect.fn(function* (a) {
        const result = yield* (yield* Client).addStarterNotes(a.lang);
        yield* out(result, () =>
          result.notes
            .map((n) => `${n.id}  ${n.title}${n.created ? "" : "  (already there)"}`)
            .join("\n"),
        );
      }, reported),
    ).pipe(Command.withDescription("Add the starter notes; those already there stay as they are")),
  ]),
);
