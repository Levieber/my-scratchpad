// What the log says of the work no request asks for, one line per run, so a job that fails or grows
// slow shows without anyone waiting on it.
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

/**
 * Runs `work` as the job `name` and logs how long it took and whether it went well. Work done for
 * each account answers with how many of them it failed for: a count, since the line names no account.
 */
export const job = <A, E, R>(
  name: "migrations" | "backup" | "files" | "recurring" | "trash",
  work: Effect.Effect<A, E, R>,
  { failed = () => 0, quiet = false }: { failed?: (result: A) => number; quiet?: boolean } = {},
) =>
  Effect.suspend(() => {
    const started = performance.now();
    return Effect.onExit(work, (exit) => {
      const failures = Exit.isSuccess(exit) ? failed(exit.value) : 1;
      // Work cut short by the server stopping neither went well nor failed.
      if (Exit.hasInterrupts(exit) || (quiet && failures === 0)) return Effect.void;
      return Effect.annotateLogs(failures ? Effect.logError("job") : Effect.logInfo("job"), {
        job: name,
        ok: failures === 0,
        durationMs: Math.round(performance.now() - started),
      });
    });
  });
