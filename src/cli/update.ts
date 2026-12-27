// Knowing about a newer `pad` and installing it. Nothing here runs unless asked (`pad update`) or
// due (the notice, every few hours), and the notice never fails a command. Every outside effect is a
// parameter, so test/cli/update.test.ts runs it all without a network.
import { createHash } from "node:crypto";
import { chmod, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import { type Bundle, verifyAttestation } from "@/cli/attestation";
import { snappyDecode } from "@/cli/snappy";
import {
  assetName,
  CHECK_INTERVAL_MS,
  checkDue,
  compareVersions,
  isNewer,
  parseChecksums,
  RELEASE_REPO,
  RETRY_INTERVAL_MS,
  updateNotice,
} from "@/shared/domain/release";

export const RELEASES_API = "https://api.github.com";

export type Release = { tag: string; body: string; assets: Map<string, string> };

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const GITHUB = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };

export const latestRelease = async (fetchFn: Fetch, api = RELEASES_API, signal?: AbortSignal) => {
  const res = await fetchFn(`${api}/repos/${RELEASE_REPO}/releases/latest`, {
    headers: GITHUB,
    ...(signal && { signal }),
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for the latest release`);
  const json = (await res.json()) as {
    tag_name?: string;
    body?: string | null;
    assets?: { name: string; browser_download_url: string }[];
  };
  if (!json.tag_name) throw new Error("the latest release has no tag");
  return {
    tag: json.tag_name,
    body: json.body ?? "",
    assets: new Map((json.assets ?? []).map((a) => [a.name, a.browser_download_url])),
  } satisfies Release;
};

/** Whether the person turned the check off: `PAD_NO_UPDATE_CHECK` set to anything but empty, 0 or false. */
export const checkDisabled = (env: Record<string, string | undefined>) =>
  !["", "0", "false"].includes((env["PAD_NO_UPDATE_CHECK"] ?? "").toLowerCase());

type UpdateState = { checked_at: number | null; latest?: string; failed?: boolean };

const readState = async (path: string): Promise<UpdateState> => {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8")) as {
      checked_at?: unknown;
      latest?: unknown;
      failed?: unknown;
    };
    return {
      checked_at: typeof parsed.checked_at === "number" ? parsed.checked_at : null,
      ...(typeof parsed.latest === "string" && { latest: parsed.latest }),
      ...(parsed.failed === true && { failed: true }),
    };
  } catch {
    return { checked_at: null };
  }
};

const writeState = (path: string, state: UpdateState) =>
  writeFile(path, JSON.stringify(state) + "\n");

/**
 * The line to print when a newer release is out. Looks at GitHub at most every few hours on
 * success (and retries after 15 minutes on failure), writing `checked_at` before the request so
 * an unreachable network doesn't stall every command. Caches `latest` so known updates keep
 * showing between network checks until `pad` upgrades. Null when up to date, disabled, or failed.
 */
export const updateCheck = async ({
  statePath,
  current,
  env,
  fetchFn,
  now = Date.now(),
  api = RELEASES_API,
  timeoutMs = 2000,
}: {
  statePath: string;
  current: string;
  env: Record<string, string | undefined>;
  fetchFn: Fetch;
  now?: number;
  api?: string;
  timeoutMs?: number;
}) => {
  try {
    if (checkDisabled(env)) return null;
    const state = await readState(statePath);
    const interval = state.failed ? RETRY_INTERVAL_MS : CHECK_INTERVAL_MS;
    if (!checkDue(state.checked_at, now, interval)) {
      return state.latest && isNewer(state.latest, current) ? updateNotice(state.latest) : null;
    }
    await mkdir(dirname(statePath), { recursive: true });
    await writeState(statePath, {
      checked_at: now,
      failed: true,
      ...(state.latest && { latest: state.latest }),
    });
    const release = await latestRelease(fetchFn, api, AbortSignal.timeout(timeoutMs));
    await writeState(statePath, { checked_at: now, latest: release.tag });
    return isNewer(release.tag, current) ? updateNotice(release.tag) : null;
  } catch {
    return null;
  }
};

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const download = async (fetchFn: Fetch, url: string) => {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`downloading ${basename(new URL(url).pathname)}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};

/** GitHub's attestations for a file's digest, as it keeps them. */
const attestationsOf = async (fetchFn: Fetch, api: string, digest: string) => {
  const res = await fetchFn(`${api}/repos/${RELEASE_REPO}/attestations/sha256:${digest}`, {
    headers: GITHUB,
  });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for the attestations`);
  // GitHub sends the bundle inline, or a `bundle_url` to it, compressed with snappy.
  const json = (await res.json()) as {
    attestations?: { bundle: Bundle | null; bundle_url?: string }[];
  };
  return Promise.all(
    (json.attestations ?? []).map(async ({ bundle, bundle_url }): Promise<Bundle> => {
      if (bundle) return bundle;
      if (!bundle_url) throw new Error("an attestation has no bundle");
      return JSON.parse(
        new TextDecoder().decode(snappyDecode(await download(fetchFn, bundle_url))),
      );
    }),
  );
};

export type Updated =
  | { status: "current"; version: string }
  | { status: "ahead"; version: string; latest: string }
  | { status: "updated"; from: string; to: string; notes: string };

/**
 * Replaces the program at `exe` with the release's file for this system, once the file is proved to
 * come from this repository's release workflow (its attestation, and the checksums' own) and to
 * match SHA256SUMS. A file failing either is never written over the program.
 */
export const installRelease = async ({
  release,
  current,
  exe,
  platform,
  arch,
  fetchFn,
  api = RELEASES_API,
  attest = verifyAttestation,
  onProgress,
}: {
  release: Release;
  current: string;
  exe: string;
  platform: string;
  arch: string;
  fetchFn: Fetch;
  api?: string;
  attest?: (digest: string, bundles: Bundle[]) => Promise<void>;
  onProgress?: (message: string) => void;
}): Promise<Updated> => {
  const name = assetName(platform, arch);
  if (!name) throw new Error(`there is no pad release for ${platform} ${arch}`);
  const compared = compareVersions(release.tag, current);
  if (compared !== null && compared < 0)
    return { status: "ahead", version: current, latest: release.tag.replace(/^v/, "") };
  if (!isNewer(release.tag, current)) return { status: "current", version: current };
  const urls = { file: release.assets.get(name), sums: release.assets.get("SHA256SUMS") };
  if (!urls.file || !urls.sums) throw new Error(`${release.tag} has no ${name} or SHA256SUMS`);

  onProgress?.(`Downloading ${release.tag} (${name})...`);
  const sums = await download(fetchFn, urls.sums);
  const file = await download(fetchFn, urls.file);
  onProgress?.("Verifying checksum and attestation...");
  for (const [what, bytes] of [
    ["SHA256SUMS", sums],
    [name, file],
  ] as const) {
    const digest = sha256(bytes);
    try {
      await attest(digest, await attestationsOf(fetchFn, api, digest));
    } catch (e) {
      throw new Error(
        `${what} failed its attestation check: ${e instanceof Error ? e.message : String(e)}`,
        { cause: e },
      );
    }
  }
  if (parseChecksums(new TextDecoder().decode(sums)).get(name) !== sha256(file))
    throw new Error(`${name} doesn't match SHA256SUMS`);

  onProgress?.(`Installing pad ${release.tag}...`);
  await replaceExecutable(exe, file, platform);
  return {
    status: "updated",
    from: current,
    to: release.tag.replace(/^v/, ""),
    notes: release.body,
  };
};

/**
 * Where the running program is moved aside to: `<exe>.old`, or another name beside it while that one
 * is still there. A session open since an earlier update runs it (`pad mcp`), and Windows removes no
 * running program: it goes with the first update after that session ends.
 */
const asideOf = async (exe: string) => {
  const old = `${exe}.old`;
  const left = (await readdir(dirname(exe)))
    .filter(
      (name) =>
        name.startsWith(basename(old)) && /^(-\d+)?$/.test(name.slice(basename(old).length)),
    )
    .map((name) => join(dirname(exe), name));
  await Promise.allSettled(left.map((path) => rm(path, { force: true })));
  return (await readdir(dirname(exe))).includes(basename(old)) ? `${old}-${Date.now()}` : old;
};

/**
 * Writes `bytes` as the program at `exe`. A running program can't be overwritten on Windows, so
 * there the old file is moved aside (`asideOf`); elsewhere the new file replaces it in one rename.
 */
export const replaceExecutable = async (exe: string, bytes: Uint8Array, platform: string) => {
  const next = join(dirname(exe), `.${basename(exe)}.new`);
  await writeFile(next, bytes);
  try {
    await chmod(next, 0o755);
    if (platform === "win32") {
      const old = await asideOf(exe);
      await rename(exe, old);
      try {
        await rename(next, exe);
      } catch (e) {
        await rename(old, exe);
        throw e;
      }
    } else {
      await rename(next, exe);
    }
  } catch (e) {
    await rm(next, { force: true });
    throw e;
  }
};
