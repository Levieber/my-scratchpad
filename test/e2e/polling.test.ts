// What an open tab costs while nothing changes: the polled collections are revalidated by the
// browser's own HTTP cache, so each poll is a 304 with no body, and a change still shows at once.
// The server's request log is what is counted: what it answered, not what the page was told.
import { expect } from "bun:test";

import { describeE2E, eventually, poll, row, test, useApp } from "@test/e2e/support";

const POLLED = ["/api/notes", "/api/tags", "/api/views", "/api/pins"];

describeE2E("polling an idle tab", () => {
  const app = useApp();

  /** The different statuses the server gave the polled collections, from `since` (a count of log lines) on. */
  const statuses = (since: number) => [
    ...new Set(
      app.server.logs.slice(since).flatMap(({ annotations }) => {
        const { route, status } = annotations as { route?: string; status?: number };
        return route && POLLED.includes(route) && status ? [status] : [];
      }),
    ),
  ];

  /**
   * The app open on its list, and `pollAll`: polls until every address of the collections (the
   * notes have more than one) is answered once more, and nothing is still on its way. It polls
   * again for one that is missing: the app skips a poll of what it is still reading, which it can
   * be for a moment after the network is done.
   */
  const open = async () => {
    const context = await app.context();
    const asked = new Set<string>();
    const answered = new Set<string>();
    const inFlight = new Set<unknown>();
    context.on("request", (request) => {
      if (!POLLED.includes(new URL(request.url()).pathname)) return;
      asked.add(request.url());
      inFlight.add(request);
    });
    context.on("requestfinished", (request) => {
      if (inFlight.delete(request)) answered.add(request.url());
    });
    context.on("requestfailed", (request) => inFlight.delete(request));
    const page = await context.newPage();
    await page.goto("/notes");
    const quiet = () =>
      eventually(() => {
        expect([...new Set([...asked].map((url) => new URL(url).pathname))].toSorted()).toEqual(
          POLLED.toSorted(),
        );
        expect(inFlight.size).toBe(0);
      });
    const pollAll = async () => {
      await quiet();
      answered.clear();
      await eventually(async () => {
        await poll(page);
        await quiet();
        expect([...answered].toSorted()).toEqual([...asked].toSorted());
      });
    };
    return { page, pollAll };
  };

  test("after the first answer, every poll of the collections is a 304", async () => {
    await app.api.create({ body: "alpha", tags: ["one"] });
    const { page, pollAll } = await open();
    await row(page, "alpha").waitFor();
    await pollAll();

    const since = app.server.logs.length;
    for (let i = 0; i < 3; i++) await pollAll();

    expect(statuses(since)).toEqual([304]);
    // The 304 hands the page its cached body: the list is still on screen.
    expect(await row(page, "alpha").count()).toBe(1);
  });

  test("a note an agent writes shows up on the next poll, and the polls after it are 304 again", async () => {
    const { page, pollAll } = await open();
    await pollAll();

    await app.api.create({ body: "from an agent" });
    // A write makes each address answer 200 once.
    await pollAll();
    await row(page, "from an agent").waitFor();

    const since = app.server.logs.length;
    await pollAll();
    expect(statuses(since)).toEqual([304]);
  });
});
