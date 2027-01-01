import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";

import { CancelledError, notifyManager, QueryObserver } from "@tanstack/react-query";
import { serverNote } from "@test/modules/offline/ui/fake-server";
import { freshHour } from "@test/shared/ui/fresh-hour";
import { settled } from "@test/shared/ui/settled";

import { baseOf, fieldsOf } from "@/modules/offline/ui/helpers/outbox";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import type { Note } from "@/shared/domain/domain";
import { ApiError, TimedOut } from "@/shared/ui/helpers/api-error";
import { type LoggedError, onErrorEvent } from "@/shared/ui/helpers/error-log";
import { failedReads } from "@/shared/ui/helpers/failed-reads";

// The cache is keyed by the browser's origin.
globalThis.location ??= { origin: "http://pad.test" } as Location;
const { keys, queryClient, settle } = await import("@/app/ui/helpers/queries");

const KEY = keys.list("", 50);
const DOWN = new ApiError(500, "internal", "boom");

const DELETED: Outcome = {
  sent: { op: "delete", id: "other", seq: 1 },
  note: null,
  merged: false,
  conflict: false,
};

let steady: ReturnType<typeof spyOn<Performance, "now">>;
// Each test starts long after the one before, whose failures would else count as repeats.
beforeEach(() => {
  steady = spyOn(performance, "now").mockReturnValue(freshHour().getTime());
});
afterEach(() => {
  steady.mockRestore();
  queryClient.clear();
});

/** What `body` has logged, and whether a read is told as failed after it. */
async function told(body: () => Promise<unknown>) {
  const heard: LoggedError[] = [];
  const stop = onErrorEvent((event) => heard.push(event));
  const printed = spyOn(console, "error").mockImplementation(() => {});
  try {
    await body();
    return { logged: heard.map((e) => e.code ?? e.kind), failed: failedReads.get() };
  } finally {
    stop();
    printed.mockRestore();
  }
}

const broken = () => Promise.reject(DOWN);
const reading = (queryFn: () => Promise<unknown>, retryDelay = 0) =>
  queryClient.query({ queryKey: KEY, queryFn, retryDelay }).catch(() => {});

/** The server fails the list, and a write lands before it is asked again. */
async function failsThenDropped() {
  const read = reading(broken, 60_000);
  while (!queryClient.getQueryState(KEY)?.fetchFailureCount) await Bun.sleep(0);
  settle(DELETED);
  await read;
}

describe("a read of the list", () => {
  test("dropped because a write landed isn't a failure: the app asks again by itself", async () => {
    const never = () => new Promise<never>(() => {});
    const dropped = () => {
      const read = reading(never);
      settle(DELETED);
      return read;
    };
    expect(await told(dropped)).toEqual({ logged: [], failed: false });
  });

  test("dropped with nothing to show yet is asked again at once, and one with content isn't", async () => {
    const asked = { empty: 0, shown: 0 };
    const shownKey = keys.list("shown", 50);
    queryClient.setQueryData(shownKey, []);
    const never = () => new Promise<never>(() => {});
    const observers = [
      new QueryObserver(queryClient, {
        queryKey: KEY,
        queryFn: () => (++asked.empty === 1 ? never() : Promise.resolve([])),
      }),
      new QueryObserver(queryClient, {
        queryKey: shownKey,
        queryFn: () => (++asked.shown, never()),
      }),
    ];
    const stops = observers.map((observer) => observer.subscribe(() => {}));
    try {
      expect(asked).toEqual({ empty: 1, shown: 1 });
      settle(DELETED);
      await Bun.sleep(0);
      expect(asked).toEqual({ empty: 2, shown: 1 });
      expect(queryClient.getQueryData(KEY)).toEqual([]);
    } finally {
      stops.forEach((stop) => stop());
    }
  });

  test("that the server doesn't answer is logged, and told on the screen", async () => {
    expect(await told(() => reading(broken))).toEqual({ logged: ["internal"], failed: true });
  });

  test("that fails each time it is asked is told, however often a write drops it", async () => {
    await failsThenDropped();
    expect(await told(failsThenDropped)).toEqual({ logged: [], failed: false });
    expect(await told(failsThenDropped)).toEqual({ logged: ["internal"], failed: true });
  });

  test("with something to show isn't told of one slow try, only once all are used up", async () => {
    queryClient.setQueryData(KEY, []);
    const seen: boolean[] = [];
    const late = () => (seen.push(failedReads.get()), Promise.reject(new TimedOut()));
    expect(await told(() => reading(late))).toEqual({ logged: ["timeout"], failed: true });
    expect(seen).toEqual([false, false, false]);
  });

  test("with nothing to show is dropped once, then let finish and asked again after", async () => {
    const answers: ((list: unknown[]) => void)[] = [];
    const observer = new QueryObserver(queryClient, {
      queryKey: KEY,
      queryFn: () =>
        new Promise<unknown[]>((resolve) => {
          answers.push(resolve);
        }),
    });
    const stop = observer.subscribe(() => {});
    try {
      for (const asked of [2, 2, 2]) {
        settle(DELETED);
        await Bun.sleep(0);
        expect(answers).toHaveLength(asked);
      }
      answers[1]!([]);
      await settled();
      expect(queryClient.getQueryData(KEY)).toEqual([]);
      expect(answers).toHaveLength(3);
      answers[2]!([]);
      await settled();
      expect(answers).toHaveLength(3);
    } finally {
      stop();
    }
  });

  test("let finish while a write lands is shown with that write in it", async () => {
    const answers: ((list: Note[]) => void)[] = [];
    const shown: string[][] = [];
    const observer = new QueryObserver(queryClient, {
      queryKey: KEY,
      queryFn: () =>
        new Promise<Note[]>((resolve) => {
          answers.push(resolve);
        }),
    });
    // As `useQuery` does: told of a change a moment later, it draws what is there by then.
    const draw = notifyManager.batchCalls(() => {
      const { data } = observer.getCurrentResult();
      if (data) shown.push(data.map((n) => n.title));
    });
    const stop = observer.subscribe(draw);
    const saved = serverNote({ id: "kept", title: "As saved" });
    try {
      settle({
        ...DELETED,
        sent: { op: "save", id: "first", seq: 1, fields: fieldsOf(saved), base: null },
      });
      await Bun.sleep(0);
      settle(DELETED);
      settle({
        ...DELETED,
        sent: {
          op: "save",
          id: "kept",
          seq: 2,
          fields: fieldsOf(saved),
          base: baseOf(saved),
        },
        note: saved,
      });
      answers[1]!([
        serverNote({ id: "other", title: "Deleted" }),
        serverNote({ id: "kept", title: "From before" }),
      ]);
      await settled();
      expect(shown.length).toBeGreaterThan(0);
      for (const titles of shown) expect(titles).toEqual(["As saved"]);
    } finally {
      stop();
    }
  });

  test("of one note is dropped by a save of that note alone, whose answer it never covers", async () => {
    const answers = new Map<string, (note: Note) => void>();
    const read = (id: string) => () =>
      new Promise<Note>((resolve) => {
        answers.set(id, resolve);
      });
    // As the breadcrumbs do: one that was dropped is asked again.
    const readPage = (): Promise<Note> =>
      queryClient
        .query({ queryKey: keys.note("page"), queryFn: read("page") })
        .catch((e) => (e instanceof CancelledError ? readPage() : Promise.reject(e)));
    const page = readPage();
    const observer = new QueryObserver(queryClient, {
      queryKey: keys.note("open"),
      queryFn: read("open"),
    });
    const stop = observer.subscribe(() => {});
    const saved = serverNote({ id: "open", title: "As saved" });
    try {
      settle(DELETED);
      await settled();
      settle(DELETED);
      settle({
        ...DELETED,
        sent: { op: "save", id: "open", seq: 2, fields: fieldsOf(saved), base: null },
        note: saved,
      });
      answers.get("open")!(serverNote({ id: "open", title: "From before" }));
      answers.get("page")!(serverNote({ id: "page", title: "Above it" }));
      expect((await page).title).toBe("Above it");
      await settled();
      expect(queryClient.getQueryData<Note>(keys.note("open"))?.title).toBe("As saved");
    } finally {
      stop();
    }
  });

  test("gets no write from before something else dropped it, as pinning does", async () => {
    const pinned = serverNote({ id: "other", title: "Restored" });
    const answers: ((list: Note[]) => void)[] = [];
    const observer = new QueryObserver(queryClient, {
      queryKey: keys.pins,
      queryFn: () =>
        new Promise<Note[]>((resolve) => {
          answers.push(resolve);
        }),
    });
    const stop = observer.subscribe(() => {});
    try {
      settle(DELETED);
      await settled();
      settle(DELETED);
      await queryClient.cancelQueries({ queryKey: keys.pins });
      void queryClient.invalidateQueries({ queryKey: keys.pins });
      await settled();
      answers.at(-1)!([pinned]);
      await settled();
      expect(queryClient.getQueryData<Note[]>(keys.pins)).toEqual([pinned]);
    } finally {
      stop();
    }
  });

  test("starts its count again once the server answers", async () => {
    await failsThenDropped();
    await failsThenDropped();
    await reading(() => Promise.resolve([]));
    expect(await told(failsThenDropped)).toEqual({ logged: [], failed: false });
  });
});
