import { describe, expect, test } from "bun:test";

import { SearchStore } from "@/web/lib/search-store";

describe("SearchStore", () => {
  test("filter updates q immediately and debounces asked", async () => {
    const store = new SearchStore("", 20);
    store.filter("a");
    store.filter("ab");
    store.filter("abc");
    expect(store.get()).toEqual({ q: "abc", asked: "", limit: 50, space: null });

    await Bun.sleep(35);
    expect(store.get()).toEqual({ q: "abc", asked: "abc", limit: 50, space: null });
  });

  test("apply updates q and asked synchronously and cancels pending debounce timers", async () => {
    const store = new SearchStore("", 20);
    store.loadMore();
    expect(store.get().limit).toBe(100);

    store.filter("stale typing");
    expect(store.get()).toEqual({ q: "stale typing", asked: "", limit: 50, space: null });

    // Immediate view navigation or popstate cancels the pending debounce timer.
    store.apply("#task");
    expect(store.get()).toEqual({ q: "#task", asked: "#task", limit: 50, space: null });

    await Bun.sleep(35);
    expect(store.get()).toEqual({ q: "#task", asked: "#task", limit: 50, space: null });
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
    expect(store.get()).toEqual({ q: "#work", asked: "#work", limit: 50, space: null });
  });
});
