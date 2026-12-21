---
name: dependencies
description: How my-scratchpad pins, adds, and upgrades dependencies, Bun versions, GitHub Actions, and Dependabot PRs. Use when adding, removing or upgrading a package, reviewing/fixing a Dependabot PR, bumping Bun (packageManager, Dockerfile, @types/bun), touching bunfig.toml or .github/dependabot.yml, or when test/dependencies.test.ts fails.
---

# Dependencies

How dependencies, runtimes, and workflow checkers are pinned, added, and upgraded. Settings live in `package.json`, `bunfig.toml` (and `.infra/bunfig.toml`), `mise.toml`, and `.github/dependabot.yml` (each carries comments explaining why). `test/dependencies.test.ts` enforces the file-level rules below.

## Hard rules

- **Exact versions only** (`exact = true` in `bunfig.toml` and `.infra/bunfig.toml`; version ranges fail tests). Releases younger than 1 day are refused (`minimumReleaseAge`); Dependabot waits longer (`cooldown`) so its proposals install cleanly.
- **Few runtime dependencies**: justify any new runtime package (`effect` carries no runtime dependencies of its own; `sigstore` is carried only for `pad update` attestation checks in `src/cli/attestation.ts`). `knip` (`bun run lint`) fails on unused packages. Never add `trustedDependencies` without explaining why in the PR (`bun pm untrusted` lists candidates).
- **One test runner (`bun test`)**: never add Vitest, Vite, Jest, or Node-bound test tools. Property tests use `fast-check` directly. Test tools are `devDependencies` and never imported from `src/` (`@ui-sdk/core` is a devDependency solely for `checkPattern` in `test/e2e/a11y.ts`; pinned exactly as a beta, enforced by `test/architecture.test.ts`).
- **Families move together** (every member on the exact same release, each grouped in `.github/dependabot.yml`):
  - `effect` + `@effect/*`
  - `react`, `react-dom` + `@types/react`, `@types/react-dom`
  - `@tanstack/*`
  - `tailwindcss` + `@tailwindcss/*`
  - When adding a package that shares a scope/peer with a family (`bun why <pkg>`), add it to that family's group in `.github/dependabot.yml` (or create a new group).
- **Lockfile guard**: `bun test` fails if `bun.lock` holds duplicate copies of a direct dependency or peer (`<member>/<pkg> → <pkg>@<ver>`), preventing split state (`effect`/`react`) and cryptic type errors. Align every member of the family and run `bun install`.
- **One Bun version**: `packageManager` in `package.json` (read by CI `oven-sh/setup-bun`) and `oven/bun:<ver>` in `Dockerfile` must match (`test/dependencies.test.ts`). Also bump `@types/bun`, and check the `oven/bun` image's Debian release (`docker run --rm --entrypoint cat oven/bun:<ver> /etc/os-release`) to move the runtime stage when it moves.
- **GitHub Actions & non-npm tools**: pin actions to full commit SHAs with the release in a comment (`bun run lint:actions` rejects tags). Pin `actionlint`, `ffmpeg`, `hadolint`, `shellcheck`, and `zizmor` in `mise.toml` + `mise.lock` (not managed by Dependabot):
  ```sh
  mise up --bump
  mise lock --platform linux-x64,linux-arm64,macos-arm64
  ```

## How updates arrive

Dependabot opens monthly PRs per ecosystem: root `bun`, `.infra/` Alchemy IaC (own lockfile), the Raycast extension (`integrations/apps/raycast/`, own lockfile, `@raycast/*` moving together; check it with `bun run build` there), GitHub Actions, and the `Dockerfile` Bun image. Minor/patch updates are grouped per ecosystem; majors stay separate so each can be reviewed and reverted cleanly.

## Checklist: upgrading or reviewing a Dependabot PR

1. **Read the changelog** for every version crossed (breaking changes, changed defaults, deprecations).
2. **Collect waiting cleanups**: run `rg -i <package>` and include any TODO, workaround, lint disable, or documented limit that the release fixes on the same PR.
3. **Suggest useful new features** in the PR description (what each could replace or enable, or that none apply). Do **not** adopt them in the upgrade PR — wanted ones get their own issue.
4. **Run package-specific checks** (and note what was checked in the PR):
   - **`effect` major**: refresh vendored `repos/effect/` to the same release so agent references match the code.
   - **Bun**: sync `packageManager`, `Dockerfile` tag, `@types/bun`, and the Debian runtime stage; revalidate built-in `bun check` / `bun lint` / `bun fmt` against upstream (`bunx --package typescript@<ver> tsc -p tsconfig.json --noEmit`, `bunx tsrs -p tsconfig.json --noEmit`, `bunx oxlint`, `bunx oxfmt`) whenever a finding looks suspicious or changes. Do **not** add `typescript`, `oxlint`, `oxfmt`, or `tsrs` to `package.json`.
   - **Deferred Bun features (`reactCompiler`, CI cache)**: re-validate and report in the PR if a future Bun release or repo growth makes `reactCompiler` (bundle size vs render gain) or `bun pm cache pack`/`unpack` (install time vs cache overhead) improve the workflow.
   - **`.infra/` Alchemy IaC**: run `bun update --cwd .infra`, `bun run lint:iac`, and `bun --cwd .infra run plan`.
5. **Handling Dependabot PRs & manual upgrades**:
   - Lockfile guard failed → bump remaining family members on the PR's branch (`bun add <member>@<ver>`, `-d` for devDeps), run `bun install`, commit lockfile.
   - Bun version mismatch → sync `packageManager`, `@types/bun`, and Debian base on its branch.
   - Manual family upgrade → `bun update <member>... --latest` (use `bun outdated` to inspect); keep major updates in their own commit.
   - Closing beats patching: if superseded by a manual upgrade, close the Dependabot PR.
6. **Verify before pushing**:
   ```sh
   bun run test:unit && bun run lint
   ```
   (Plus `bun run lint:iac` for `.infra/`/`Dockerfile`/`scripts/*.sh`, `bun run lint:actions` for `.github/workflows/`, and relevant `bun test test/e2e/<file>` for UI/browser packages.)
