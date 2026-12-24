import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";

import { api } from "@/app/ui/helpers/api";
import { sharedNote } from "@/modules/sharing/ui/helpers/shared-note";
import { ERROR_MESSAGES, type ErrorCode } from "@/shared/domain/errors";
import { ruled } from "@/shared/domain/rules";
import { en, ptBR } from "@/shared/i18n";
import {
  answerOf,
  ApiError,
  explain,
  Offline,
  TimedOut,
  wording,
} from "@/shared/ui/helpers/api-error";
import { dictionary } from "@/shared/ui/helpers/lang";

const failure = (sent: Promise<unknown>) =>
  sent.then(
    () => {
      throw new Error("it was answered");
    },
    (e: unknown) => e,
  );
const page = (status: number) =>
  new Response("<html><h1>Bad gateway</h1></html>", {
    status,
    headers: { "content-type": "text/html" },
  });
const words = dictionary.web.shell;

describe("an answer that isn't the server's", () => {
  test("is worded from its status, whatever a proxy sent with it", async () => {
    const bodies = [
      () => page(502),
      () => new Response(null, { status: 503 }),
      () => Response.json({ status: "error", message: "Application failed" }, { status: 504 }),
    ];
    for (const body of bodies) {
      const e = await failure(answerOf(body()));
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).message).toBe(words.serverDown);
    }
  });

  test("says what to change when a proxy refuses the size or the pace", async () => {
    const { payloadTooLarge, tooManyRequests } = dictionary.errors;
    expect(explain(await failure(answerOf(page(413))))).toBe(payloadTooLarge);
    expect(explain(await failure(answerOf(page(429))))).toBe(tooManyRequests);
    expect(explain(await failure(answerOf(page(403))))).toBe(words.notDone);
  });

  test("is a bad gateway when it passes for a success, as a captive network's page does", async () => {
    expect(await failure(answerOf(page(200)))).toMatchObject({
      status: 502,
      message: words.serverDown,
    });
  });
});

describe("the request's id", () => {
  const answer = (status: number, error: ErrorCode) =>
    failure(
      answerOf(
        Response.json(
          { error, message: ERROR_MESSAGES[error] },
          { status, headers: { "x-request-id": "req-1" } },
        ),
      ),
    );

  test("follows a failure of the server's, in the app's language, and not a refusal", async () => {
    expect(explain(await answer(500, "internal"))).toEndWith(` ${words.requestId("req-1")}`);
    expect(explain(await answer(404, "noteNotFound"))).toBe(dictionary.errors.noteNotFound);
  });

  test("leaves the wording alone, so the same failure replaces its toast", async () => {
    expect(wording(await answer(500, "internal"))).toBe(dictionary.errors.internal);
  });
});

test("an API refusal keeps its code and rule", async () => {
  const res = Response.json({ error: "invalidBody", ...ruled("noteEmpty") }, { status: 400 });
  expect(await failure(answerOf(res))).toMatchObject({
    status: 400,
    code: "invalidBody",
    rule: "noteEmpty",
  });
});

describe("through the clients", () => {
  afterEach(() => mock.restore());

  test("the app's and the shared page's requests word a proxy's page alike", async () => {
    spyOn(globalThis, "fetch").mockImplementation((() =>
      Promise.resolve(page(502))) as unknown as typeof fetch);
    expect(explain(await failure(api.health()))).toBe(words.serverDown);
    expect(explain(await failure(sharedNote("token")))).toBe(words.serverDown);
  });
});

describe("explain", () => {
  test("never quotes a browser's exception", () => {
    for (const e of [
      new TypeError("Failed to fetch"),
      new DOMException("The quota has been exceeded.", "QuotaExceededError"),
      "thrown text",
    ])
      expect(explain(e)).toBe(words.notDone);
  });

  test("tells no connection from no answer", () => {
    expect(explain(new Offline())).toBe(words.signInOffline);
    expect(explain(new TimedOut())).toBe(words.timedOut);
  });

  test("has its words in both languages", () => {
    for (const text of ["serverDown", "notDone", "signInOffline", "timedOut"] as const)
      expect(ptBR.web.shell[text]).not.toBe(en.web.shell[text]);
  });
});
