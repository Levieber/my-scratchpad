import { describe, expect, test } from "bun:test";

import { SearchStore } from "@/modules/search/ui/helpers/search-store";

describe("SearchStore", () => {
  test("filter updates q immediately and debounces asked", async () => {
    const store = new SearchStore("", 20);
    store.filter("a");
    store.filter("ab");
    store.filter("abc");
    expect(store.get()).toEqual({
      q: "abc",
      asked: "",
      limit: 50,
      reached: 50,
      space: null,
      sort: null,
    });

    await Bun.sleep(35);
    expect(store.get()).toEqual({
      q: "abc",
      asked: "abc",
      limit: 50,
      reached: 50,
      space: null,
      sort: null,
    });
  });

  test("apply updates q and asked synchronously and cancels pending debounce timers", async () => {
    const store = new SearchStore("", 20);
    store.loadMore();
    expect(store.get().limit).toBe(100);

    store.filter("stale typing");
    expect(store.get()).toEqual({
      q: "stale typing",
      asked: "",
      limit: 50,
      reached: 50,
      space: null,
      sort: null,
    });

    // Immediate view navigation or popstate cancels the pending debounce timer.
    store.apply("#task");
    expect(store.get()).toEqual({
      q: "#task",
      asked: "#task",
      limit: 50,
      reached: 50,
      space: null,
      sort: null,
    });

    await Bun.sleep(35);
    expect(store.get()).toEqual({
      q: "#task",
      asked: "#task",
      limit: 50,
      reached: 50,
      space: null,
      sort: null,
    });
  });

  test("notifies subscribers on changes and skips redundant apply calls", () => {
    const store = new SearchStore("#init", 20);
    let calls = 0;
    const off = store.subscribe(() => {
      calls++;
    });

    store.apply("#init");
    expect(calls).toBe(0);

    store.apply("#next");
    expect(calls).toBe(1);

    store.loadMore();
    expect(calls).toBe(2);
    expect(store.get().limit).toBe(100);

    off();
    store.apply("");
    expect(calls).toBe(2);
  });
  test("a Space narrows any search: it survives one, and starts the list at its first page", () => {
    const store = new SearchStore("", 20, "s1");
    store.apply("#work");
    expect(store.get().space).toBe("s1");
    store.loadMore();
    store.setSpace("s1");
    expect(store.get().limit).toBe(100);
    store.setSpace(null);
    expect(store.get()).toEqual({
      q: "#work",
      asked: "#work",
      limit: 50,
      reached: 50,
      space: null,
      sort: null,
    });
  });

  test("the Spaces to choose from stay those of the notes read before one was chosen", () => {
    const store = new SearchStore("#work", 20);
    store.loadMore();
    store.setSpace("s1");
    expect([store.get().limit, store.get().reached]).toEqual([50, 100]);
    // Read on in the Space, only its own notes are more.
    for (let i = 0; i < 3; i++) store.loadMore();
    expect([store.get().limit, store.get().reached]).toEqual([200, 100]);
    store.setSpace(null);
    store.loadMore();
    expect([store.get().limit, store.get().reached]).toEqual([100, 100]);
    store.filter("#other");
    expect(store.get().reached).toBe(50);
  });
});
