// Keeping `pad` itself current: the program, not the notes.
import { basename } from "node:path";

import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { t } from "@/cli/i18n";
import { out, reported } from "@/cli/root";
import { installRelease, latestRelease, RELEASES_API } from "@/cli/update";
import { failure } from "@/client/client";
import { whyOf } from "@/shared/i18n";
import { VERSION } from "@/shared/version";

const failed = (e: unknown) => failure(1, (d) => d.cli.updateStopped(whyOf(e, d)));

export const update = Command.make(
  "update",
  {},
  Effect.fn(function* () {
    const exe = process.execPath;
    // Run from source, the program is Bun itself: nothing of pad's to replace.
    if (/^bun(\.exe)?$/i.test(basename(exe)))
      yield* Effect.fail(failure(1, (d) => d.cli.fromSource));
    // PAD_RELEASES_API points the check at another GitHub, for tests; the attestation's signer is pinned in the program either way.
    const api = process.env["PAD_RELEASES_API"] || RELEASES_API;
    const result = yield* Effect.tryPromise({
      try: async () =>
        installRelease({
          release: await latestRelease(fetch, api),
          current: VERSION,
          exe,
          platform: process.platform,
          arch: process.arch,
          fetchFn: fetch,
          api,
        }),
      catch: failed,
    });
    yield* out(result, () =>
      result.status === "current"
        ? t.cli.latest(result.version)
        : `${t.cli.updated(result.from, result.to)}\n\n${result.notes.trim()}`,
    );
  }, reported),
).pipe(Command.withDescription(t.cli.help.update));
