// What a component's documented examples look like, each run over its own sample notes.
import * as Effect from "effect/Effect";

import {
  COMPONENT_DOCS,
  type ComponentPreview,
  SAMPLES_DAY,
} from "@/modules/blocks/domain/components";
import { runPlayground } from "@/modules/docs/server/playground";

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
          notes
            ? runPlayground({ body: block, notes, today: SAMPLES_DAY }, "UTC")
            : Effect.succeed(null),
          (run): ComponentPreview => ({ block, note: run && run.note }),
        ),
      ));
    made.set(name, previews);
    return previews;
  });
