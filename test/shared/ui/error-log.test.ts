import { afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";

import { freshHour } from "@test/shared/ui/fresh-hour";

import { ERROR_MESSAGES } from "@/shared/domain/errors";
import { ApiError, Offline, TimedOut, Unauthorized } from "@/shared/ui/helpers/api-error";
import { type LoggedError, logError, onErrorEvent } from "@/shared/ui/helpers/error-log";

const SECRET = "my diary, token pad_abc123";

let heard: LoggedError[] = [];
let stop = () => {};
let printed: ReturnType<typeof spyOn>;
let steady: ReturnType<typeof spyOn<Performance, "now">>;

beforeEach(() => {
  // Each test starts long after the one before, whose errors would else count as repeats.
  const start = freshHour();
  setSystemTime(start);
  steady = spyOn(performance, "now").mockReturnValue(start.getTime());
  heard = [];
  stop = onErrorEvent((event) => heard.push(event));
  printed = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  stop();
  printed.mockRestore();
  steady.mockRestore();
  setSystemTime();
});

describe("logError", () => {
  test("tells the console and the listeners what the API answered", () => {
    logError(
      new ApiError(400, "invalidBody", "x", { rule: "parentMissing", params: ["n1"] }),
      "write",
      true,
    );
    expect(heard).toEqual([
      {
        kind: "api",
        code: "invalidBody",
        rule: "parentMissing",
        status: 400,
        action: "write",
        shown: true,
        rawMessage: ERROR_MESSAGES.invalidBody,
        timestamp: new Date().toISOString(),
      },
    ]);
    expect(printed.mock.calls).toEqual([[heard[0]]]);
  });

  test("never holds the words of an error, which may quote a note or a token", () => {
    const multiline = new Error(`${SECRET}\n${SECRET} (at line:1:2)`);
    const named = new SyntaxError(`Unexpected "${SECRET}"`);
    const errors = [
      multiline,
      named,
      SECRET,
      { body: SECRET },
      new ApiError(400, "invalidFormula", SECRET),
      new ApiError(400, SECRET, SECRET),
      new ApiError(400, "invalidParent", "x", { rule: "parentMissing", params: [SECRET] }),
    ];
    for (const e of errors) logError(e, "write", true);
    expect(heard).toHaveLength(errors.length);
    expect(JSON.stringify(heard)).not.toContain("diary");
    expect(JSON.stringify(printed.mock.calls)).not.toContain("diary");
  });

  test("names the request, and still records a failure that repeats once", () => {
    const failure = (id: string) => new ApiError(500, "internal", "x", {}, id);
    logError(failure("req-1"), "read", true);
    logError(failure("req-2"), "read", true);
    expect(heard.map((event) => event.requestId)).toEqual(["req-1"]);
  });

  test("keeps where an unexpected error happened, and its type", () => {
    logError(new TypeError(SECRET), "uncaught", true);
    expect(heard[0]).toMatchObject({ kind: "unexpected", rawMessage: "TypeError" });
    expect(heard[0]?.stack).toContain("error-log.test.ts");
  });

  test("records a poll's failure once a minute, and another failure at once", () => {
    const failed = () => logError(new ApiError(500, "internal", "x"), "read", true);
    failed();
    failed();
    expect(heard).toHaveLength(1);
    logError(new TimedOut(), "read", true);
    expect(heard).toHaveLength(2);
    steady.mockReturnValue(performance.now() + 60_000);
    failed();
    expect(heard).toHaveLength(3);
  });

  test("records a failure again after a minute, though the device's clock was set back", () => {
    const failed = () => logError(new ApiError(500, "internal", "x"), "read", true);
    failed();
    setSystemTime(new Date(Date.now() - 3_600_000));
    steady.mockReturnValue(performance.now() + 60_000);
    failed();
    expect(heard).toHaveLength(2);
  });

  test("leaves out being offline or signed out, which are states and not errors", () => {
    logError(new Offline(), "read", false);
    logError(new Unauthorized(), "read", false);
    expect(heard).toEqual([]);
  });

  test("tells a listener nothing once it has stopped", () => {
    stop();
    logError(new TimedOut(), "write", true);
    expect(heard).toEqual([]);
  });
});
