import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type Bundle, isFromRelease, subjectsOf, verifyAttestation } from "@/cli/attestation";
import {
  checkDisabled,
  installRelease,
  latestRelease,
  type Release,
  replaceExecutable,
  updateCheck,
} from "@/cli/update";

const dir = mkdtempSync(join(tmpdir(), "pad-update-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The message a promise rejects with, null when it doesn't. */
const failure = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const FILE = "new pad program";
const SUMS = `${sha(FILE)}  pad-linux-x64\n`;
const release = (over: Partial<Release> = {}): Release => ({
  tag: "v0.2.0",
  body: "### Features\n* **cli:** pad update",
  assets: new Map([
    ["pad-linux-x64", "https://dl/pad-linux-x64"],
    ["SHA256SUMS", "https://dl/SHA256SUMS"],
  ]),
  ...over,
});

/** A GitHub that serves the release's files and one attestation per digest. */
const github = (files: Record<string, string> = { "pad-linux-x64": FILE, SHA256SUMS: SUMS }) => {
  const seen: string[] = [];
  const fetchFn = async (url: string) => {
    seen.push(url);
    const asset = Object.keys(files).find((n) => url === `https://dl/${n}`);
    if (asset) return new Response(files[asset]);
    const digest = /attestations\/sha256:(.+)$/.exec(url)?.[1];
    return digest
      ? json({ attestations: [{ bundle: { digest } }] })
      : new Response("", { status: 404 });
  };
  return { fetchFn, seen };
};

const install = (over: Partial<Parameters<typeof installRelease>[0]> = {}) => {
  const exe = join(dir, `pad-${Math.random().toString(36).slice(2)}`);
  writeFileSync(exe, "old pad program");
  return {
    exe,
    run: () =>
      installRelease({
        release: release(),
        current: "0.1.0",
        exe,
        platform: "linux",
        arch: "x64",
        fetchFn: github().fetchFn,
        attest: async () => {},
        ...over,
      }),
  };
};

describe("pad update", () => {
  test("replaces the program with the release's file, and says what changed", async () => {
    const { exe, run } = install();
    expect(await run()).toEqual({
      status: "updated",
      from: "0.1.0",
      to: "0.2.0",
      notes: "### Features\n* **cli:** pad update",
    });
    expect(readFileSync(exe, "utf8")).toBe(FILE);
  });

  test("does nothing when already current or ahead of latest", async () => {
    const { exe, run } = install({ current: "0.2.0" });
    expect(await run()).toEqual({ status: "current", version: "0.2.0" });
    expect(readFileSync(exe, "utf8")).toBe("old pad program");
    const ahead = install({ current: "0.3.0" });
    expect(await ahead.run()).toEqual({ status: "ahead", version: "0.3.0", latest: "0.2.0" });
    expect(readFileSync(ahead.exe, "utf8")).toBe("old pad program");
  });

  test("reports download, verification, and install progress steps", async () => {
    const steps: string[] = [];
    const { run } = install({ onProgress: (msg) => void steps.push(msg) });
    await run();
    expect(steps).toEqual([
      "Downloading v0.2.0 (pad-linux-x64)...",
      "Verifying checksum and attestation...",
      "Installing pad v0.2.0...",
    ]);
  });

  test("reads an attestation GitHub keeps apart, compressed, behind a bundle_url", async () => {
    const stored = readFileSync(
      join(import.meta.dir, "..", "fixtures", "attestation-bundle.json.sn"),
    );
    const seen: Bundle[][] = [];
    const fetchFn = async (url: string) =>
      url === "https://blob/bundle.sn"
        ? new Response(stored)
        : url.includes("/attestations/")
          ? json({ attestations: [{ bundle: null, bundle_url: "https://blob/bundle.sn" }] })
          : github().fetchFn(url);
    const { run } = install({
      fetchFn,
      attest: async (_digest, bundles) => void seen.push(bundles),
    });
    await run();
    expect(seen[0]![0]!.dsseEnvelope!.payload).toBeString();
  });

  test("checks the attestation of the file and of the checksums, by their digests", async () => {
    const asked: string[] = [];
    const { run } = install({ attest: async (digest) => void asked.push(digest) });
    await run();
    expect(asked.toSorted()).toEqual([sha(FILE), sha(SUMS)].toSorted());
  });

  test("stops, leaving the program as it was, when an attestation fails", async () => {
    const { exe, run } = install({
      attest: async () => {
        throw new Error("signed by someone else");
      },
    });
    expect(await failure(run())).toMatch(/failed its attestation check: signed by someone else/);
    expect(readFileSync(exe, "utf8")).toBe("old pad program");
  });

  test("stops when the file isn't the one SHA256SUMS lists", async () => {
    const { exe, run } = install({
      fetchFn: github({ "pad-linux-x64": "tampered", SHA256SUMS: SUMS }).fetchFn,
    });
    expect(await failure(run())).toContain("pad-linux-x64 doesn't match SHA256SUMS");
    expect(readFileSync(exe, "utf8")).toBe("old pad program");
  });

  test("refuses a system without a release, and a release without its file", async () => {
    expect(await failure(install({ platform: "freebsd" }).run())).toContain("no pad release");
    expect(await failure(install({ release: release({ assets: new Map() }) }).run())).toContain(
      "has no pad-linux-x64",
    );
  });

  test("moves the running file aside on Windows, and puts it back if the new one can't land", async () => {
    const exe = join(dir, "pad.exe");
    writeFileSync(exe, "old");
    await replaceExecutable(exe, new TextEncoder().encode("new"), "win32");
    expect([readFileSync(exe, "utf8"), readFileSync(`${exe}.old`, "utf8")]).toEqual(["new", "old"]);
    // A second update replaces the first's leftover.
    await replaceExecutable(exe, new TextEncoder().encode("newer"), "win32");
    expect([readFileSync(exe, "utf8"), readFileSync(`${exe}.old`, "utf8")]).toEqual([
      "newer",
      "new",
    ]);
    // One still running (an agent's open session) can't be removed: it stays, and the update lands.
    // A folder stands for it, which can't be removed as a file either.
    rmSync(`${exe}.old`);
    mkdirSync(`${exe}.old`);
    await replaceExecutable(exe, new TextEncoder().encode("newest"), "win32");
    expect(readFileSync(exe, "utf8")).toBe("newest");
    rmSync(`${exe}.old`, { recursive: true });
    await replaceExecutable(exe, new TextEncoder().encode("last"), "win32");
    expect(
      readdirSync(dir)
        .filter((name) => name.startsWith("pad.exe"))
        .toSorted(),
    ).toEqual(["pad.exe", "pad.exe.old"]);
    // A folder that doesn't exist: nothing to rename, nothing left behind.
    expect(
      await failure(
        replaceExecutable(join(dir, "gone", "pad.exe"), new TextEncoder().encode("x"), "win32"),
      ),
    ).not.toBeNull();
  });
});

describe("the daily check", () => {
  const state = () => join(dir, `state-${Math.random().toString(36).slice(2)}.json`);
  const releases =
    (tag: string, calls: string[] = []) =>
    async (url: string) => {
      calls.push(url);
      return json({ tag_name: tag, body: "", assets: [] });
    };
  const base = { current: "0.1.0", env: {} };

  test("caches the latest tag between checks and retries failed checks after 15 minutes", async () => {
    const statePath = state();
    const calls: string[] = [];
    const now = Date.UTC(2026, 0, 2);
    const first = await updateCheck({
      ...base,
      statePath,
      fetchFn: releases("v0.2.0", calls),
      now,
    });
    expect(first).toContain(
      "pad v0.2.0 is out: https://github.com/Levieber/my-scratchpad/releases/tag/v0.2.0",
    );
    // Between network checks, the cached newer tag still prints without hitting GitHub again.
    expect(
      await updateCheck({
        ...base,
        statePath,
        fetchFn: releases("v0.2.0", calls),
        now: now + 60_000,
      }),
    ).toContain("v0.2.0");
    expect(calls).toHaveLength(1);
    // Once upgraded past the cached tag, the notice goes quiet without hitting GitHub.
    expect(
      await updateCheck({
        ...base,
        current: "0.2.0",
        statePath,
        fetchFn: releases("v0.2.0", calls),
        now: now + 120_000,
      }),
    ).toBeNull();
    expect(calls).toHaveLength(1);
    // After 4 hours, checks GitHub again.
    expect(
      await updateCheck({
        ...base,
        statePath,
        fetchFn: releases("v0.3.0", calls),
        now: now + 4 * 3_600_000,
      }),
    ).toContain("v0.3.0");
    expect(calls).toHaveLength(2);
    // A failed check retries after 15 minutes instead of waiting 4 hours.
    const failState = state();
    let hits = 0;
    const flaky = async (url: string) => {
      hits += 1;
      if (hits === 1) throw new Error("offline");
      return releases("v0.4.0")(url);
    };
    expect(await updateCheck({ ...base, statePath: failState, fetchFn: flaky, now })).toBeNull();
    expect(
      await updateCheck({
        ...base,
        statePath: failState,
        fetchFn: flaky,
        now: now + 5 * 60_000,
      }),
    ).toBeNull();
    expect(hits).toBe(1);
    expect(
      await updateCheck({
        ...base,
        statePath: failState,
        fetchFn: flaky,
        now: now + 16 * 60_000,
      }),
    ).toContain("v0.4.0");
    expect(hits).toBe(2);
  });

  test("is quiet when current, when turned off, and when anything fails", async () => {
    expect(
      await updateCheck({ ...base, statePath: state(), fetchFn: releases("v0.1.0") }),
    ).toBeNull();
    const calls: string[] = [];
    expect(
      await updateCheck({
        ...base,
        env: { PAD_NO_UPDATE_CHECK: "1" },
        statePath: state(),
        fetchFn: releases("v9.0.0", calls),
      }),
    ).toBeNull();
    expect(calls).toEqual([]);
    const statePath = state();
    const failing = async () => {
      throw new Error("offline");
    };
    expect(await updateCheck({ ...base, statePath, fetchFn: failing })).toBeNull();
    // The failed look still counts, so a dead network isn't retried by every command.
    expect(existsSync(statePath)).toBe(true);
    // A state file that can't be written (its folder is a file): quiet, and nothing is asked.
    const file = join(dir, "a-file");
    writeFileSync(file, "");
    const calls2: string[] = [];
    expect(
      await updateCheck({
        ...base,
        statePath: join(file, "state"),
        fetchFn: releases("v2.0.0", calls2),
      }),
    ).toBeNull();
    expect(calls2).toEqual([]);
    // A folder that doesn't exist yet (the first run) is made.
    expect(
      await updateCheck({
        ...base,
        statePath: join(dir, "new", "folder", "state"),
        fetchFn: releases("v2.0.0"),
      }),
    ).toContain("v2.0.0");
  });

  test("reads PAD_NO_UPDATE_CHECK like a switch", () => {
    expect(checkDisabled({ PAD_NO_UPDATE_CHECK: "1" })).toBe(true);
    expect(checkDisabled({ PAD_NO_UPDATE_CHECK: "yes" })).toBe(true);
    for (const off of [undefined, "", "0", "false"])
      expect(checkDisabled({ PAD_NO_UPDATE_CHECK: off })).toBe(false);
  });

  test("reads the latest release's tag, notes and files", async () => {
    const got = await latestRelease(async () =>
      json({
        tag_name: "v1.2.3",
        body: null,
        assets: [{ name: "a", browser_download_url: "https://x/a" }],
      }),
    );
    expect(got).toEqual({ tag: "v1.2.3", body: "", assets: new Map([["a", "https://x/a"]]) });
    expect(await failure(latestRelease(async () => json({}, 500)))).toContain("500");
    expect(await failure(latestRelease(async () => json({})))).toContain("no tag");
  });
});

describe("attestations", () => {
  const SAN =
    "URI:https://github.com/Levieber/my-scratchpad/.github/workflows/release.yml@refs/heads/main";
  const statement = (digest: string) =>
    Buffer.from(
      JSON.stringify({ subject: [{ name: "pad", digest: { sha256: digest } }] }),
    ).toString("base64");

  test("reads the digests a statement is about, and nothing from a broken one", () => {
    expect(subjectsOf({ dsseEnvelope: { payload: statement("abc") } })).toEqual(["abc"]);
    expect(subjectsOf({ dsseEnvelope: { payload: "%%%" } })).toEqual([]);
    expect(subjectsOf({})).toEqual([]);
  });

  test("a bundle with no usable certificate is not from the release", () => {
    expect(isFromRelease({ dsseEnvelope: { payload: statement("abc") } }, "abc")).toBe(false);
    expect(
      isFromRelease(
        {
          verificationMaterial: { certificate: { rawBytes: "bm90IGEgY2VydA==" } },
          dsseEnvelope: { payload: statement("abc") },
        },
        "abc",
      ),
    ).toBe(false);
  });

  /** A self-signed certificate naming `san`, as a bundle's: the identity checks need a real one. */
  const bundleFor = (san: string, digest: string): Bundle => {
    const out = join(dir, `cert-${Math.random().toString(36).slice(2)}`);
    const made = Bun.spawnSync([
      "openssl",
      "req",
      "-x509",
      "-newkey",
      "ed25519",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=test",
      "-addext",
      `subjectAltName=${san}`,
      "-keyout",
      `${out}.key`,
      "-out",
      `${out}.pem`,
    ]);
    if (!made.success) throw new Error(made.stderr.toString());
    const der = readFileSync(`${out}.pem`, "utf8").replace(/-----[A-Z ]+-----|\s/g, "");
    return {
      verificationMaterial: { certificate: { rawBytes: der } },
      dsseEnvelope: { payload: statement(digest) },
    };
  };

  test("needs the release workflow's identity, the file's digest and a valid signature", async () => {
    const signature: string[] = [];
    const check = async () => void signature.push("checked");
    const good = bundleFor(SAN, "abc");
    await verifyAttestation("abc", [good], check);
    expect(signature).toEqual(["checked"]);

    // Another workflow, another repository, or a tag instead of main: refused before any signature check.
    for (const san of [
      SAN.replace("release.yml", "ci.yml"),
      SAN.replace("Levieber", "Mallory"),
      SAN.replace("heads/main", "tags/v0.2.0"),
    ])
      expect(await failure(verifyAttestation("abc", [bundleFor(san, "abc")], check))).toContain(
        "no attestation from this project's release workflow",
      );
    // Right signer, but about another file.
    expect(await failure(verifyAttestation("other", [good], check))).toContain("no attestation");
    expect(signature).toEqual(["checked"]);

    // Right signer and file, a signature Sigstore doesn't accept.
    expect(
      await failure(
        verifyAttestation("abc", [good], async () => {
          throw new Error("bad chain");
        }),
      ),
    ).toContain("signature is not valid (bad chain)");
  });
});
