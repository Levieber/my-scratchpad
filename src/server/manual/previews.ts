// What a component's documented examples look like: each runs over its own sample notes, in a
// database of its own in memory, through the code a shared note's page is made with. No account's
// notes are near it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import { sharedNote } from "@/server/shares";
import { Store } from "@/server/storage/store";
import { COMPONENT_DOCS, type ComponentExample, type ComponentPreview } from "@/shared/components";

// The day the samples are written for: their dates are fixed, and `this-month` has to find them.
const TODAY = Date.parse("2026-12-10T12:00:00.000Z");
const MONTH = 30 * 24 * 60 * 60 * 1000;

const clockAt = (now: number): Clock.Clock => ({
  currentTimeMillisUnsafe: () => now,
  currentTimeMillis: Effect.succeed(now),
  currentTimeNanosUnsafe: () => BigInt(now) * 1_000_000n,
  currentTimeNanos: Effect.succeed(BigInt(now) * 1_000_000n),
  monotonicTimeNanosUnsafe: () => BigInt(now) * 1_000_000n,
  monotonicTimeNanos: Effect.succeed(BigInt(now) * 1_000_000n),
  sleep: () => Effect.void,
});

const at =
  (now: number) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, Clock.Clock, clockAt(now));

const noteOf = ({ block, sample_data: samples = [] }: ComponentExample) =>
  Effect.gen(function* () {
    const store = yield* Store;
    const user = yield* store.createUser("sample");
    const notes = store.forUser(user.id);
    const ids = new Map<string, string>();
    // A title that comes again is the same note, changed a month later.
    for (const [i, { title, tags }] of samples.entries()) {
      const known = ids.get(title);
      const when = at(TODAY - (samples.length - i) * MONTH);
      const { id } = known
        ? yield* when(notes.update(known, { tags: [...tags] }))
        : yield* when(notes.create({ title, tags: [...tags] }));
      ids.set(title, id);
    }
    const host = yield* notes.create({ title: "Example", body: block });
    const { share } = yield* notes.share(host.id, [...ids.values()]);
    return yield* sharedNote(store, share.token, "UTC");
  }).pipe(at(TODAY), Effect.provide(Store.layer(":memory:")), Effect.orDie);

const made = new Map<string, readonly ComponentPreview[]>();

/** Each example of a component as its page shows it; undefined for a name no component has. */
export const componentPreviews = (name: string) =>
  Effect.gen(function* () {
    const doc = COMPONENT_DOCS.find((d) => d.name === name);
    if (!doc) return undefined;
    // The same every time: the samples, the day and the code are the build's.
    const previews =
      made.get(name) ??
      (yield* Effect.forEach(doc.examples, (example) =>
        Effect.map(
          example.sample_data ? noteOf(example) : Effect.succeed(null),
          (note): ComponentPreview => ({ block: example.block, note }),
        ),
      ));
    made.set(name, previews);
    return previews;
  });
