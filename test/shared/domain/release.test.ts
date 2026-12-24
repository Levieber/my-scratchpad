import { describe, expect, test } from "bun:test";

import {
  assetName,
  CHECK_INTERVAL_MS,
  checkDue,
  compareVersions,
  formatReleaseNotes,
  isNewer,
  isReleaseSigner,
  parseChecksums,
  RETRY_INTERVAL_MS,
  updateNotice,
} from "@/shared/domain/release";

describe("releases", () => {
  test("orders versions numerically, not as text", () => {
    expect(isNewer("v0.10.0", "0.9.0")).toBe(true);
    expect(isNewer("0.2.0", "0.2.0")).toBe(false);
    expect(isNewer("0.1.9", "0.2.0")).toBe(false);
    expect(compareVersions("v1.0.0", "0.99.99")).toBeGreaterThan(0);
    // A pre-release or a dev build is never called newer or older.
    expect(compareVersions("1.0.0-rc.1", "0.1.0")).toBeNull();
    expect(isNewer("dev", "0.1.0")).toBe(false);
  });

  test("names the file for each system, and none for the others", () => {
    expect(assetName("win32", "x64")).toBe("pad-windows-x64.exe");
    expect(assetName("darwin", "arm64")).toBe("pad-macos-arm64");
    expect(assetName("linux", "x64")).toBe("pad-linux-x64");
    expect(assetName("linux", "arm64")).toBe("pad-linux-arm64");
    expect(assetName("darwin", "x64")).toBeNull();
    expect(assetName("freebsd", "x64")).toBeNull();
  });

  test("reads sha256sum's lines", () => {
    const a = "a".repeat(64);
    const b = "B".repeat(64);
    expect(parseChecksums(`${a}  pad-linux-x64\n${b} *pad-windows-x64.exe\nnot a line\n`)).toEqual(
      new Map([
        ["pad-linux-x64", a],
        ["pad-windows-x64.exe", "b".repeat(64)],
      ]),
    );
  });

  test("accepts only this repository's release workflow, on main", () => {
    const ok =
      "URI:https://github.com/Levieber/my-scratchpad/.github/workflows/release.yml@refs/heads/main";
    expect(isReleaseSigner(ok)).toBe(true);
    for (const bad of [
      ok.replace("Levieber", "Mallory"),
      ok.replace("release.yml", "ci.yml"),
      ok.replace("refs/heads/main", "refs/tags/v0.2.0"),
      ok.replace("my-scratchpad", "my-scratchpad-fork"),
      ok.replace("release.yml", "releaseXyml"),
      `${ok}.evil`,
      "email:someone@example.com",
    ])
      expect(isReleaseSigner(bad)).toBe(false);
  });

  test("checks every 4 hours on success and retries after 15 minutes on failure", () => {
    const now = Date.UTC(2026, 0, 2);
    expect(checkDue(null, now)).toBe(true);
    expect(checkDue(now - 60_000, now)).toBe(false);
    expect(checkDue(now - CHECK_INTERVAL_MS, now)).toBe(true);
    expect(checkDue(now - 10 * 60_000, now, RETRY_INTERVAL_MS)).toBe(false);
    expect(checkDue(now - RETRY_INTERVAL_MS, now, RETRY_INTERVAL_MS)).toBe(true);
    expect(checkDue(now + 1000, now)).toBe(true);
  });

  test("formats Release Please markdown into compact terminal text", () => {
    const raw = [
      "## [0.10.0](https://github.com/Levieber/my-scratchpad/compare/v0.9.0...v0.10.0) (2026-12-21)",
      "",
      "",
      "### Features",
      "",
      "* **apps:** raycast extension ([#373](https://github.com/Levieber/my-scratchpad/issues/373)) ([6ce6675](https://github.com/Levieber/my-scratchpad/commit/6ce6675))",
      "",
      "### Bug Fixes",
      "",
      "* **build:** disable aot on split server executables ([#388](https://github.com/Levieber/my-scratchpad/issues/388)) ([f4b932f](https://github.com/Levieber/my-scratchpad/commit/f4b932f))",
      "",
    ].join("\n");
    expect(formatReleaseNotes(raw)).toBe(
      [
        "Features:",
        "- **apps:** raycast extension (#373)",
        "",
        "Bug Fixes:",
        "- **build:** disable aot on split server executables (#388)",
      ].join("\n"),
    );
  });

  test("the notice names the version and its page", () => {
    expect(updateNotice("v0.2.0")).toBe(
      "pad v0.2.0 is out: https://github.com/Levieber/my-scratchpad/releases/tag/v0.2.0 (pad update)",
    );
  });
});
