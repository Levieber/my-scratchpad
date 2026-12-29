// Any request to the API with the sign-in `pad` has, as `gh api` does for GitHub: for a script, for
// trying things, and for what has no command yet.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { bodyOf, fieldsFrom, headersFrom, pathOn, withQuery } from "@/cli/api-request";
import { many } from "@/cli/flags";
import { forStderr, forStdout, jsonForStdout, onScreen, writeOut } from "@/cli/output";
import { pad, readBytes, readText, reported, usage } from "@/cli/root";
import { type Answer, Client, METHODS } from "@/client/client";
import { ClientConfig } from "@/config/client";

/** As `--input` and `@` name one: `-` is stdin. */
const named = (path: string) => (path === "-" ? undefined : path);

const headOf = ({ status, headers }: Answer) =>
  [
    `HTTP/1.1 ${status}`,
    ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
    "\r\n",
  ].join("\r\n");

/** Writes the body as it comes, or, on a screen, whole and with its control characters as marks. */
const show = ({ headers, body }: Answer) => {
  if (!onScreen())
    return Stream.runForEach(body, (piece) =>
      Effect.sync(() => {
        writeOut(piece);
      }),
    );
  const isJson = /[/+]json\b/.test(headers["content-type"] ?? "");
  return Effect.map(Stream.mkString(Stream.decodeText(body)), (text) => {
    if (text) writeOut((isJson ? jsonForStdout : forStdout)(text.replace(/\n?$/, "\n")));
  });
};

export const api = Command.make(
  "api",
  {
    path: Argument.String("path").pipe(
      Argument.withDescription("From the server's address on, such as /api/notes"),
    ),
    method: Flag.String("method").pipe(
      Flag.withAlias("X"),
      Flag.withDescription(`${METHODS.join(", ")}; GET, or POST when there are fields or a body`),
      Flag.optional,
    ),
    rawField: many(
      "raw-field",
      "name=value, sent as text; name[inner]= is inside name, and name[]= adds to a list (repeatable)",
    ).pipe(Flag.withAlias("f")),
    field: many(
      "field",
      "The same, where true, false, null and whole numbers aren't text, and @file is what the file holds, @- stdin (repeatable)",
    ).pipe(Flag.withAlias("F")),
    input: Flag.String("input").pipe(
      Flag.withDescription(
        "A file to send as the body, - for stdin; JSON, unless a Content-Type header says otherwise. Fields then go in the query",
      ),
      Flag.optional,
    ),
    header: many("header", "'Name: value' (repeatable)").pipe(Flag.withAlias("H")),
    include: Flag.Boolean("include").pipe(
      Flag.withAlias("i"),
      Flag.withDescription("Print the answer's status and headers before it"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const input = Option.getOrUndefined(a.input);
    if (a.include && (yield* pad).json)
      return yield* usage("--include prints more than JSON: leave out --json.");
    const isSent = input !== undefined || a.rawField.length + a.field.length > 0;
    const asked = Option.getOrElse(a.method, () => (isSent ? "POST" : "GET")).toUpperCase();
    const method = METHODS.find((known) => known === asked);
    if (!method) return yield* usage(`--method ${asked} isn't one of ${METHODS.join(", ")}.`);
    const isRead = method === "GET" || method === "HEAD";
    if (isRead && input !== undefined)
      return yield* usage(`A ${method} has no body: leave out --input, or use another --method.`);
    const fromStdin = a.field.filter((field) => /^[^=]*=@-$/.test(field)).length;
    if (fromStdin + (input === "-" ? 1 : 0) > 1)
      return yield* usage("Only one thing can be read from stdin.");

    const { url } = yield* ClientConfig;
    const path = yield* pathOn(url, a.path);
    const { "content-type": type = "application/json", ...headers } = yield* headersFrom(a.header);
    const fields = yield* fieldsFrom(a.rawField, a.field, (file) => readText(named(file)));
    const inQuery = isRead || input !== undefined;
    const bytes =
      input !== undefined
        ? yield* readBytes(named(input))
        : !inQuery && fields.length
          ? new TextEncoder().encode(yield* bodyOf(fields))
          : undefined;

    const answer = yield* (yield* Client).call({
      method,
      path: inQuery ? withQuery(path, fields) : path,
      headers,
      body: bytes && { bytes, type },
    });
    if (answer.refusal) {
      if (a.include) yield* Console.error(forStderr(headOf(answer).trimEnd()));
      return yield* answer.refusal;
    }
    if (a.include) writeOut(forStdout(headOf(answer)));
    return yield* show(answer);
  }, reported),
).pipe(
  Command.withShortDescription("Send any request to the API with your sign-in"),
  Command.withDescription(
    "Send any request to the API with your sign-in, and print the answer as it came. It asks nothing before a change: a DELETE is done at once, for good where the API deletes for good.",
  ),
  Command.withExamples([
    { command: "pad api /openapi.json", description: "Every endpoint, and what each takes" },
    {
      command: 'pad api /api/notes -X GET -f "q=#market" -F limit=5',
      description: "Read: with GET, the fields go in the query",
    },
    {
      command: 'pad api /api/notes -f "body=Buy milk" -f "tags[]=market"',
      description: "Write: the fields are the JSON that is sent",
    },
  ]),
);
