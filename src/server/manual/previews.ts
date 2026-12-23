// What a component's documented examples look like, each run over its own sample notes.
import * as Effect from "effect/Effect";

import { at, runPlayground } from "@/server/playground";
import { COMPONENT_DOCS, type ComponentPreview } from "@/shared/components";

// The day the samples are written for: their dates are fixed, and `this-month` has to find them.
const TODAY = Date.parse("2026-12-10T12:00:00.000Z");

const made = new Map<string, readonly ComponentPreview[]>();

/** Each example of a component as its page shows it; undefined for a name no component has. */
export const componentPreviews = (name: string) =>
  Effect.gen(function* () {
    const doc = COMPONENT_DOCS.find((d) => d.name === name);
    if (!doc) return undefined;
    // The same every time: the samples, the day and the code are the build's.
    const previews =
      made.get(name) ??
      (yield* Effect.forEach(doc.examples, ({ block, sample_data: notes }) =>
        Effect.map(
          notes ? at(TODAY)(runPlayground({ body: block, notes }, "UTC")) : Effect.succeed(null),
          (run): ComponentPreview => ({ block, note: run && run.note }),
        ),
      ));
    made.set(name, previews);
    return previews;
  });
