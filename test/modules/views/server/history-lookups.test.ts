import { expect, test } from "bun:test";

import * as Effect from "effect/Effect";

import type { UserStoreShape } from "@/app/storage/store";
import { historyLoader } from "@/modules/views/server/history-lookups";

/** A store that only says what it was asked. */
const recording = () => {
  const asked: string[][] = [];
  const store = {
    tagHistories: (ids: readonly string[]) =>
      Effect.sync(() => {
        asked.push([...ids]);
        return new Map();
      }),
    pagesNamed: () => Effect.succeed({ byId: null, byTitle: [{ id: "rent", title: "Rent" }] }),
  } as unknown as UserStoreShape;
  return { asked, store };
};
const options = { host: null, onlyShared: false, timeZone: "UTC" };
const ids = Array.from({ length: 200 }, (_, i) => `n${i}`);

test("every note's history is fetched in one query, and once", async () => {
  const { asked, store } = recording();
  const loader = historyLoader(
    store,
    [
      { from: null, property: "amount" },
      { from: null, property: "price" },
      { from: "Rent", property: "amount" },
    ],
    options,
  );
  await Effect.runPromise(loader.load(ids));
  await Effect.runPromise(loader.load(ids.slice(0, 10)));
  expect(asked).toEqual([[...ids, "rent"]]);
});

test("a formula that reads no history asks for none", async () => {
  const { asked, store } = recording();
  await Effect.runPromise(historyLoader(store, [], options).load(ids));
  expect(asked).toEqual([]);
});

test("history() of a named note asks for that note alone", async () => {
  const { asked, store } = recording();
  const loader = historyLoader(store, [{ from: "Rent", property: "amount" }], options);
  await Effect.runPromise(loader.load(ids));
  expect(asked).toEqual([["rent"]]);
});
