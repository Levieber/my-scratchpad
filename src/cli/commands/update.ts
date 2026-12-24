// Keeping `pad` itself current: the program, not the notes.
import * as Command from "effect/cli/Command";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";

import { runsFromSource } from "@/cli/program";
import { out, pad, reported } from "@/cli/root";
import { installRelease, latestRelease, RELEASES_API } from "@/cli/update";
import { ApiError } from "@/client/client";
import { formatReleaseNotes, releaseUrl } from "@/shared/domain/release";
import { VERSION } from "@/shared/domain/version";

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
    if (runsFromSource(exe))
      yield* Effect.fail(
        new ApiError({ status: 1, message: "pad runs from source here; update it with git pull." }),
      );
    const { json: asJson } = yield* pad;
    const progress = (message: string) => {
      if (!asJson) console.error(message);
    };
    // PAD_RELEASES_API points the check at another GitHub, for tests; the attestation's signer is pinned in the program either way.
    const api = process.env["PAD_RELEASES_API"] || RELEASES_API;
    if (!asJson) yield* Console.error("Checking for updates...");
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
          onProgress: progress,
        }),
      catch: failed,
    });
    yield* out(result, () => {
      if (result.status === "current") return `pad v${result.version} is up to date.`;
      if (result.status === "ahead")
        return `pad v${result.version} is ahead of the latest release (v${result.latest}).`;
      const notes = formatReleaseNotes(result.notes);
      return [
        `Updated pad v${result.from} → v${result.to}`,
        `Release notes: ${releaseUrl(`v${result.to}`)}`,
        ...(notes ? ["", notes] : []),
        "",
        "Restart any running `pad mcp` or agent sessions to use the new version.",
      ].join("\n");
    });
  }, reported),
).pipe(
  Command.withDescription(
    "Replace pad with the latest release, after checking it came from this project",
  ),
);
