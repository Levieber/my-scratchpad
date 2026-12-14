---
name: dependencies
description: How my-scratchpad pins, adds and upgrades dependencies, and Dependabot. Use when adding, removing or upgrading a package, reviewing or fixing a Dependabot pull request, bumping Bun (packageManager, Dockerfile, @types/bun), touching bunfig.toml or .github/dependabot.yml, or when test/dependencies.test.ts fails.
---

# Dependencies

The detail is in `docs/dependencies.md`. Update it in the same change when something here moves.

- Exact versions only (`bunfig.toml` `exact = true`; the test fails on a range). Releases younger than a day are refused (`minimumReleaseAge`); Dependabot's `cooldown` is longer, so its updates install. `.railway/` has its own `bunfig.toml` and lockfile.
- A new dependency has to earn its place, runtime ones most of all. Don't add `trustedDependencies` without saying why in the PR.
- One test runner, `bun test`: no test tool that needs Vitest, Vite or Node or bundles its own TypeScript. Property tests use `fast-check` directly.
- Test tools are devDependencies and stay out of `src/`: `@ui-sdk/core` is one only for `checkPattern` in the e2e tests (`test/e2e/a11y.ts`); `test/architecture.test.ts` fails if `src/` imports it.
- Families move together, every member to the same release: `effect` + `@effect/*`; `react`, `react-dom` + their types; `@tanstack/*`; `tailwindcss` + `@tailwindcss/*`; `oxlint` + `tsrs`. A new package that shares a scope and a core with a family joins its group in `.github/dependabot.yml` (`bun why <package>` shows the links).
- `bun test` fails when `bun.lock` holds a second copy of a direct dependency or of a peer (`<member>/<package> → …`): bump the rest of the family on the same branch, then `bun install`.
- One Bun: `packageManager` in `package.json` (CI reads it) equals the `Dockerfile`'s `oven/bun` tag; bump `@types/bun` with them. The image's runtime stage is the Debian release `oven/bun` is built on; move it when that moves.
- Validating any upgrade: read every crossed version's changelog, search the repo for TODOs and workarounds the release fixes, suggest new features that could help (not adopted in the upgrade; a wanted one gets an issue), run the package's own check (`tsrs`: same findings as `tsc` of the version it ports, without `--fast`), and say in the PR what was checked.
- After an `effect` major, refresh `repos/effect` to the same release.
- GitHub Actions are pinned to a full commit, with the release in a comment (`bun run lint:actions` fails otherwise). actionlint, hadolint, shellcheck and zizmor are pinned in `mise.toml` and `mise.lock`: `mise up --bump`, then `mise lock`.
- Checks after any change: `bun test && bun run lint`; for `.railway/`, `bun run lint:iac`. A major gets its release notes read and its own commit.
