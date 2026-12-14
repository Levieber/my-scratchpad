// Keeping `pad` itself current: the program, not the notes.
import { basename } from "node:path";

import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { out, reported } from "@/cli/root";
import { installRelease, latestRelease, RELEASES_API } from "@/cli/update";
import { ApiError } from "@/client/client";
import { VERSION } from "@/shared/version";

const failed = (e: unknown) =>
  new ApiError({
    status: 1,
    message: `Update stopped: ${e instanceof Error ? e.message : String(e)}`,
  });

export const update = Command.make(
  "update",
  {},
  Effect.fn(function* () {
    const exe = process.execPath;
    // Run from source, the program is Bun itself: nothing of pad's to replace.
    if (/^bun(\.exe)?$/i.test(basename(exe)))
      yield* Effect.fail(
        new ApiError({ status: 1, message: "pad runs from source here; update it with git pull." }),
      );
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
        ? `pad v${result.version} is the latest.`
        : `Updated pad v${result.from} → v${result.to}.\n\n${result.notes.trim()}`,
    );
  }, reported),
).pipe(
  Command.withDescription(
    "Replace pad with the latest release, after checking it came from this project",
  ),
);
