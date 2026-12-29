// The `pad` root command and what every command does with its result: print it (or JSON with
// --json) and turn an API failure into one line and exit status 1.
import * as Command from "effect/cli/Command";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";

import { agent, json, model } from "@/cli/flags";
import { forStderr, forStdout, jsonForStderr, jsonForStdout, lostOutput } from "@/cli/output";
import { ApiError } from "@/client/client";
import { ClientConfig, givenAuthor } from "@/config/client";
import { queryProblems } from "@/modules/search/domain/query-problems";
import type { AnsweredNote } from "@/shared/domain/domain";
import { problemText } from "@/shared/domain/problems";

// Who `pad` writes as when its sign-in isn't an agent's: PAD_AUTHOR, else the human.
export const Author = Config.map(
  givenAuthor,
  Option.getOrElse(() => "human"),
);

export const pad = Command.make("pad").pipe(
  Command.withSharedFlags({ json, agent, model }),
  Command.withDescription(
    `pad — scratchpad CLI.

Import keeps ids, authors, dates and history, so re-importing skips notes that exist and changes nothing.
Search operators: pad ls '#launch' author:agent seo (author: human, agent, or a name); '#status:*' any value of a prefix, '#a|#b' either tag, '#amount<0' or '#due<=7d' compares a property, '#abs(amount)>=100' its magnitude (quote it: < and > are the shell's), '#date:this-month' a range of dates, in:<page id> or 'in:"Page title"' under a page, and a leading - excludes, after -- so it isn't read as a flag: pad ls -- -#log -author:human
client:mcp and caller:claude-code find what was written through a client or by a program.
An agent's own sign-in (made by \`pad agent add <name>\`): --agent <name>, or PAD_AGENT=<name> in its shell. An agent may say which model it is: --model <id> on a change, or PAD_MODEL.
Env (overrides \`pad login\`): PAD_URL, PAD_TOKEN, PAD_AUTHOR. PAD_NO_UPDATE_CHECK=1 turns off the update check.`,
  ),
);

export const usage = (message: string) => new ApiError({ status: 400, message });

/**
 * Refuses a command that is the person's alone in an agent's shell. `pad login` writes the file the
 * sign-in is read from: under an agent's it would hand the agent the person's access, and `logout`
 * would take the agent's away; an agent that could set itself up could widen its own sign-in.
 */
export const notAnAgents = (command: string) =>
  Effect.flatMap(ClientConfig, ({ profile }) =>
    Option.match(profile, {
      onNone: () => Effect.void,
      onSome: ({ name }) =>
        usage(
          `${command} is for you and your own sign-in, and this is the agent ${name}'s: run it without --agent and PAD_AGENT. An agent's is made by \`pad agent add ${name}\`.`,
        ),
    }),
  );

/** Which of several things an error is about, and how many after it weren't tried. */
type Which = { id: string; not_tried?: number };

/** An error's message, then where in the formula it is and every other field that is wrong. */
const inWords = ({ told, message, details = {} }: ApiError, of?: Which) => {
  const { formula, position = 0, problems = [] } = details;
  return [
    `pad: ${of ? `${of.id}: ` : ""}${told}`,
    ...(formula === undefined
      ? []
      : [`  ${formula.replace(/\s/g, " ")}`, `  ${" ".repeat(position)}^`]),
    ...problems.filter((p) => p.message !== message).map((p) => `pad: ${problemText(p)}`),
    ...(of?.not_tried
      ? [`pad: ${of.not_tried} more ${of.not_tried === 1 ? "was" : "were"} not tried.`]
      : []),
  ].join("\n");
};

const failed = (e: ApiError, of?: Which) =>
  Effect.flatMap(pad, ({ json: asJson }) =>
    Console.error(
      asJson
        ? jsonForStderr(
            JSON.stringify({
              ...of,
              error: e.message,
              code: e.code,
              ...e.details,
              request_id: e.requestId,
            }),
          )
        : forStderr(inWords(e, of)),
    ),
  ).pipe(Effect.andThen(Effect.sync(() => void (process.exitCode = 1))));

/**
 * API errors, and output that couldn't be written, become words on stderr (or a JSON error with
 * --json) and exit status 1.
 */
export const reported = <A, E, R>(effect: Effect.Effect<A, E | ApiError, R>) =>
  Effect.catchIf(
    effect,
    (e): e is ApiError => e instanceof ApiError,
    (e) => failed(e),
    Effect.fail,
  ).pipe(
    Effect.tap(() =>
      Effect.suspend(() => {
        const message = lostOutput();
        return message ? failed(new ApiError({ status: 1, message })) : Effect.void;
      }),
    ),
  );

/** Prints text on stdout for whatever reads it, or for a terminal to show. */
export const outText = (text: string) => Console.log(forStdout(text));

/** Prints `data` as JSON with --json, else as `human()` says. */
export const out = (data: unknown, human: () => string) =>
  Effect.flatMap(pad, ({ json: asJson }) =>
    asJson ? Console.log(jsonForStdout(JSON.stringify(data, null, 2))) : outText(human()),
  );

/** Says something about the output to the person, on stderr; nothing with --json. */
export const tell = (words: string) =>
  Effect.flatMap(pad, ({ json: asJson }) =>
    asJson ? Effect.void : Console.error(forStderr(words)),
  );

/**
 * Prints a list, or says `none` on stderr when nothing is in it: a script would read those words as
 * a result. --json has the empty list.
 */
export const outList = (data: unknown, lines: readonly string[], none: string, between = "\n") =>
  Effect.flatMap(pad, ({ json: asJson }) =>
    asJson || lines.length ? out(data, () => lines.join(between)) : tell(none),
  );

/**
 * Prints a note or a view, read or saved, and on stderr what is wrong in it: it was saved all the same, and
 * stdout stays the id or the note for whatever reads it. `data` is the JSON, which holds the
 * problems too: what was saved, unless more is said with it. An older server answers none, and a crash
 * after the save would have a script save again.
 */
export const outSaved = (
  saved: Partial<Pick<AnsweredNote, "problems">>,
  human: () => string,
  data: object = saved,
) =>
  Effect.gen(function* () {
    yield* out(data, human);
    for (const problem of saved.problems ?? []) yield* tell(`pad: ${problemText(problem)}`);
  });

/** No server, no sign-in, one that may not do this, and a proxy whose server is gone. */
const REFUSES_ALL = new Set([0, 401, 403, 502, 503, 504]);

/** What a command did to one thing: its line, its JSON, and what is wrong in what was saved. */
type Done = { data: object; line: string; problems?: AnsweredNote["problems"] | undefined };

const print = ({ data, line, problems = [] }: Done) => outSaved({ problems }, () => line, data);

/**
 * Does the same to each thing named, in order. One that fails is told on stderr, the others are
 * done all the same, and the exit status is 1. It stops only at what would refuse each of the
 * others too (`REFUSES_ALL`). --json has what one alone would for
 * one, and a list of those for several.
 */
export const doEach = <R>(
  targets: readonly string[],
  act: (target: string) => Effect.Effect<Done, ApiError, R>,
) =>
  Effect.gen(function* () {
    const [first, ...others] = targets;
    if (first !== undefined && !others.length) return yield* print(yield* act(first));
    const { json: asJson } = yield* pad;
    const done: object[] = [];
    const left = new Set(targets);
    for (const target of left) {
      left.delete(target);
      const result = yield* Effect.result(act(target));
      if (Result.isSuccess(result)) {
        if (asJson) done.push(result.success.data);
        else yield* print(result.success);
        continue;
      }
      const error = result.failure;
      const isOver = REFUSES_ALL.has(error.status);
      yield* failed(error, {
        id: target,
        ...(isOver && left.size > 0 && { not_tried: left.size }),
      });
      if (isOver) break;
    }
    if (asJson) yield* out(done, () => "");
    return undefined;
  });

/** Says on stderr what is wrong with a search: the notes it finds, or JSON of them, are stdout's. */
export const tellSearch = (q: string | undefined) =>
  Effect.forEach(
    queryProblems(q ?? ""),
    (problem) => Console.error(forStderr(`pad: ${problemText(problem)}`)),
    { discard: true },
  );

const readAs =
  <A>(read: (from: Blob) => Promise<A>) =>
  (path?: string) =>
    Effect.tryPromise({
      try: () => read(path === undefined ? Bun.stdin : Bun.file(path)),
      catch: () => usage(`Can't read ${path ?? "stdin"}.`),
    });

/** The file's bytes, or stdin's without a path; refused, naming it, when it can't be read. */
export const readBytes = readAs((from) => from.bytes());

/** The same as text: Bun's `text()` also reads the UTF-16 that PowerShell's `>` may write. */
export const readText = readAs((from) => from.text());

/** A file's or a pipe's last newline ends the input, not the note's text. */
export const chomp = (text: string) => text.replace(/\r?\n$/, "");

/** The text piped on stdin, else "" (from a terminal, or a pipe with nothing in it). */
const piped = Effect.suspend(() =>
  process.stdin.isTTY
    ? Effect.succeed("")
    : Effect.promise(() => Bun.stdin.text()).pipe(Effect.map(chomp)),
);

/** The text given as words, else piped on stdin, else "". */
export const textArg = (rest: readonly string[]) =>
  rest.length ? Effect.succeed(rest.join(" ")) : piped;
