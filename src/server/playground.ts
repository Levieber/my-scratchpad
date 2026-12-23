// A note's text and a search run over sample notes, in a database of its own in memory and through
// the code a shared note's page is made with: what the documentation's examples show, and what
// someone tries out. No account's notes are near it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import { componentsIn, sharedNote, Trial } from "@/server/shares";
import { Store } from "@/server/storage/store";
import { blockError } from "@/shared/authoring-errors";
import { componentErrorsInBody, leafComponents } from "@/shared/components";
import {
  PLAYGROUND_LIMITS,
  type PlaygroundInput,
  type PlaygroundProblem,
  type PlaygroundResult,
} from "@/shared/playground";
import { dayIn } from "@/shared/properties";
import { ruled } from "@/shared/rules";

import { readJson, readListQuery, refuse, type Request } from "./http";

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

/** The effect as if it ran at `now`. */
const at =
  (now: number) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, Clock.Clock, clockAt(now));

/** A moment when it is `day` in the zone: noon in UTC, but where that is already the next day. */
const momentOf = (day: string, tz: string) => {
  const noon = Date.parse(`${day}T12:00:00.000Z`);
  return dayIn(tz, noon) === day ? noon : Date.parse(`${day}T00:00:00.000Z`);
};

/** Collects what the text's blocks can't read or work out, each said once. */
const listening = () => {
  const places = new Map<object, Pick<PlaygroundProblem, "component" | "line">>();
  const problems: PlaygroundProblem[] = [];
  return {
    problems,
    trial: {
      placed: (block: object, place: Pick<PlaygroundProblem, "component" | "line">) =>
        void places.set(block, place),
      refused: (block: object, reason: string) => {
        const place = places.get(block);
        if (!place || problems.some((p) => p.line === place.line && p.reason === reason)) return;
        problems.push({ ...place, reason });
      },
    },
  };
};

/** Runs `input` in a time zone. Its `parent`s name notes before them: `readPlayground` sees to it. */
export const runPlayground = (input: PlaygroundInput, tz: string) =>
  input.today === undefined ? run(input, tz) : at(momentOf(input.today, tz))(run(input, tz));

const run = ({ body, query, notes: samples = [] }: PlaygroundInput, tz: string) =>
  Effect.gen(function* () {
    const store = yield* Store;
    const user = yield* store.createUser("sample");
    const notes = store.forUser(user.id);
    const now = yield* Clock.currentTimeMillis;
    const ids = new Map<string, string>();
    // Each a month after the one before, so a note's values are apart in its history.
    for (const [i, { title, tags = [], body: text, parent }] of samples.entries()) {
      const known = ids.get(title);
      const fields = {
        tags: [...tags],
        ...(text !== undefined && { body: text }),
        ...(parent !== undefined && { parent_id: ids.get(parent)! }),
      };
      const then = at(now - (samples.length - i) * MONTH);
      const { id } = known
        ? yield* then(notes.update(known, fields))
        : yield* then(notes.create({ title, ...fields }));
      ids.set(title, id);
    }
    // Before the note with the text, which isn't one of the samples.
    const search = new URLSearchParams({
      q: query ?? "",
      limit: String(PLAYGROUND_LIMITS.notes),
      tz,
    });
    const found = query === undefined ? null : yield* notes.list(yield* readListQuery(search));
    const { problems, trial } = listening();
    let note: PlaygroundResult["note"] = null;
    if (body !== undefined) {
      const host = yield* notes.create({ title: "Playground", body });
      const { share } = yield* notes.share(host.id, [...ids.values()]);
      note = yield* Effect.provideService(sharedNote(store, share.token, tz), Trial, trial);
    }
    const unread = componentErrorsInBody(body ?? "").map(({ name, line, error }) => ({
      component: name,
      line,
      reason: blockError(name, error).reason,
    }));
    return {
      found: found && found.map(({ title, tags }) => ({ title, tags })),
      note,
      problems: [...unread, ...problems].toSorted((a, b) => a.line - b.line),
    } satisfies PlaygroundResult;
  }).pipe(Effect.provide(Store.layer(":memory:")), Effect.orDie);

const text = Schema.optionalKey(Schema.String);
const Input = Schema.Struct({
  body: text,
  query: text,
  today: text,
  notes: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        title: Schema.String,
        tags: Schema.optionalKey(Schema.Array(Schema.String)),
        body: text,
        parent: text,
      }),
    ),
  ),
});

const over = (what: keyof typeof PLAYGROUND_LIMITS, count: number) =>
  count > PLAYGROUND_LIMITS[what]
    ? refuse("invalidBody", 400, ruled("playgroundLimit", String(PLAYGROUND_LIMITS[what]), what))
    : Effect.void;

/** `POST /api/playground`'s body, within the limits. */
export const readPlayground = (req: Request) =>
  Effect.gen(function* () {
    const input = yield* Effect.mapError(
      Effect.flatMap(readJson(req), Schema.decodeUnknownEffect(Input)),
      (error) =>
        error._tag === "HttpError" ? error : refuse("invalidBody", 400, ruled("playgroundShape")),
    );
    const { body, query, notes = [], today } = input;
    if ((body === undefined && query === undefined) || notes.some((n) => !n.title.trim()))
      return yield* refuse("invalidBody", 400, ruled("playgroundShape"));
    // A day the calendar doesn't have is read as another one, or as none.
    const day = Date.parse(`${today ?? "2000-01-01"}T00:00:00.000Z`);
    if (today !== undefined && (Number.isNaN(day) || dayIn("UTC", day) !== today))
      return yield* refuse("invalidBody", 400, ruled("playgroundToday"));
    // The size first: the text is only parsed for its components once it is known to be small.
    yield* over("characters", JSON.stringify(input).length);
    yield* over("notes", notes.length);
    yield* over("components", leafComponents(componentsIn(body ?? "")).length);
    const before = new Set<string>();
    for (const { title, parent } of notes) {
      if (parent !== undefined && (parent === title || !before.has(parent)))
        return yield* refuse("invalidBody", 400, ruled("playgroundParent", parent));
      before.add(title);
    }
    return input;
  });

/** Few at once: each holds a database in memory while it runs. */
export const oneOfFew = Semaphore.makeUnsafe(2).withPermits(1);
