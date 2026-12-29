// What `pad` knows about its own releases: which file is its own, which version is newer, and who
// may have built it. The network and the disk are in cli/update.ts; the decisions are here.

/** Where releases are published. */
export const RELEASE_REPO = "Levieber/my-scratchpad";
export const RELEASES_API = "https://api.github.com";

/**
 * The only workflow whose attestation `pad update` accepts: pinned here, in the program, so a file
 * from any other repository or workflow is refused whatever it claims.
 */
export const RELEASE_WORKFLOW = ".github/workflows/release.yml";

/** The OIDC issuer GitHub Actions signs with. */
export const OIDC_ISSUER = "https://token.actions.githubusercontent.com";

const SIGNER = new RegExp(
  `^URI:https://github\\.com/${RELEASE_REPO.replace("/", "\\/")}/${RELEASE_WORKFLOW.replaceAll(".", "\\.")}@refs/heads/main$`,
);

/**
 * Whether a signing certificate's subject alternative name (`URI:…`, as Node prints it) names this
 * repository's release workflow as it runs on `main`, where it builds the release.
 */
export const isReleaseSigner = (subjectAltName: string) => SIGNER.test(subjectAltName);

/** The release page of a tag, which an update notice links to. */
export const releaseUrl = (tag: string) => `https://github.com/${RELEASE_REPO}/releases/tag/${tag}`;

const SYSTEMS: Record<string, string> = {
  "linux-x64": "pad-linux-x64",
  "linux-arm64": "pad-linux-arm64",
  "darwin-arm64": "pad-macos-arm64",
  "win32-x64": "pad-windows-x64.exe",
};

/** The release file for a system (Node's platform and arch), or null where there isn't one. */
export const assetName = (platform: string, arch: string) => SYSTEMS[`${platform}-${arch}`] ?? null;

/** Every file a release carries for `pad`, and the checksums over them. */
export const RELEASE_ASSETS = [...Object.values(SYSTEMS), "SHA256SUMS"] as const;

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** `a` compared with `b` as versions (`v` optional): negative, 0 or positive; null if either isn't one. */
export const compareVersions = (a: string, b: string) => {
  const x = SEMVER.exec(a);
  const y = SEMVER.exec(b);
  if (!x || !y) return null;
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i]);
    if (d !== 0) return d;
  }
  return 0;
};

/** Whether `latest` is a version after `current`; false when either isn't one (a dev build). */
export const isNewer = (latest: string, current: string) =>
  (compareVersions(latest, current) ?? 0) > 0;

/** `sha256sum`'s lines (`<hex>  <name>`, the name optionally starred) as name → lower-case hex. */
export const parseChecksums = (text: string) => {
  const sums = new Map<string, string>();
  for (const line of text.split("\n")) {
    const m = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(line.trim());
    if (m) sums.set(m[2]!, m[1]!.toLowerCase());
  }
  return sums;
};

export const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
export const RETRY_INTERVAL_MS = 15 * 60 * 1000;

/** Whether the last check is older than `intervalMs` (or missing, or in the future). */
export const checkDue = (lastChecked: number | null, now: number, intervalMs = CHECK_INTERVAL_MS) =>
  lastChecked === null || lastChecked > now || now - lastChecked >= intervalMs;

/** The line `pad` prints when a newer release is out. */
export const updateNotice = (latest: string) => {
  const tag = latest.startsWith("v") ? latest : `v${latest}`;
  return `pad ${tag} is out: ${releaseUrl(tag)} (pad update)`;
};

/**
 * Turns GitHub release Markdown (Release Please style) into compact terminal text: drops the
 * top compare heading, unwraps links, strips trailing commit-hash links, and cleans section headers.
 */
export const formatReleaseNotes = (body: string) => {
  const lines: string[] = [];
  for (const raw of body.replace(/\r\n/g, "\n").split("\n")) {
    const trimmed = raw.trim();
    if (/^##\s+\[?\d+\.\d+\.\d+\]?/.test(trimmed)) continue;
    const heading = /^###\s+(.+)$/.exec(trimmed);
    if (heading) {
      if (lines.length && lines.at(-1) !== "") lines.push("");
      lines.push(`${heading[1]!.trim()}:`);
      continue;
    }
    const cleaned = trimmed
      .replace(/\s*\(\[[0-9a-f]{7,40}\]\([^)]+\)\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^\*\s+/, "- ");
    if (!cleaned && (lines.length === 0 || lines.at(-1) === "" || lines.at(-1)!.endsWith(":")))
      continue;
    lines.push(cleaned);
  }
  while (lines.at(-1) === "") lines.pop();
  return lines.join("\n");
};
