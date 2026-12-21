// What this build is: the commit it was built from, when, with which Bun, and where its source is.
// The builds set it (scripts/builds.ts, through `define`); run from source (dev, tests) it is dev.

export type Build = {
  /** The full commit, or "dev". */
  commit: string;
  built_at: string | null;
  bun: string | null;
  /** The repository's web address, which a commit's link starts with. */
  repo: string | null;
};

/** What `GET /api/health` answers; `version` is absent from a server older than it. */
export type Health = { ok: boolean; version?: string };

declare const PAD_BUILD: Build | undefined;
declare const PAD_COMPILED: boolean | undefined;

export const BUILD: Build =
  typeof PAD_BUILD === "undefined"
    ? { commit: "dev", built_at: null, bun: null, repo: null }
    : PAD_BUILD;

/** True in standalone executables (scripts/builds.ts); false when running from source. */
export const COMPILED: boolean = typeof PAD_COMPILED !== "undefined" && PAD_COMPILED;

const COMMIT = /^[0-9a-f]{7,40}$/;

/** A commit as people read one, its first seven characters; anything else (dev) as it is. */
export const shortCommit = (commit: string) => (COMMIT.test(commit) ? commit.slice(0, 7) : commit);

/** The build's commit on the repository's site, when it knows both. */
export const commitUrl = ({ commit, repo }: Build) =>
  repo && COMMIT.test(commit) ? `${repo}/commit/${commit}` : null;

/**
 * Whether the server runs another build than this app: both known, and neither run from source (dev
 * isn't a deploy). Only that they differ: commits alone can't say which is newer (a rollback).
 */
export const runsAnother = (app: string, server: string | null | undefined) =>
  Boolean(server) && server !== "dev" && app !== "dev" && server !== app;
