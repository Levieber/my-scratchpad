---
name: dependencies
description: Pinning, adding, and upgrading dependencies, Bun versions, GitHub Actions, and Dependabot PRs. Use when touching packages, Dependabot PRs, Bun (packageManager/Dockerfile/@types/bun), bunfig.toml, .github/dependabot.yml, or when test/dependencies.test.ts fails.
---

# Dependencies

Settings live in `package.json`, `bunfig.toml` (`.infra/bunfig.toml`), `mise.toml`, and `.github/dependabot.yml`; `test/dependencies.test.ts` enforces them.

## Hard rules

- **Exact versions only:** `exact = true` (`bunfig.toml`, `.infra/bunfig.toml`); ranges fail. `minimumReleaseAge` refuses releases < 1 day; Dependabot adds `cooldown`.
- **Minimal runtime deps:** justify new ones (`effect` has zero runtime deps; `sigstore` is only for `pad update` attestation in `src/cli/attestation.ts`). `knip` catches unused deps. Explain any `trustedDependencies` in the PR (`bun pm untrusted`).
- **Tests:** `bun test` only (no Vitest/Vite/Jest/Node runners); `fast-check` for property tests. Test tools are `devDependencies`, never imported from `src/` (`@ui-sdk/core` is beta-pinned solely for `checkPattern` in `test/e2e/a11y.ts`, enforced by `test/architecture.test.ts`).
- **Families move together** (exact same version, grouped in `.github/dependabot.yml`): `effect`+`@effect/*`; `react`/`react-dom`+`@types/react`/`@types/react-dom`; `@tanstack/*`; `tailwindcss`+`@tailwindcss/*`. Check peers (`bun why <pkg>`) and group new family members.
- **Lockfile guard:** `bun test` rejects duplicate direct/peer copies (`<member>/<pkg> → <pkg>@<ver>`); align the family and run `bun install`.
- **One Playwright version:** upgrading `playwright-core` also changes the image CI's Firefox and WebKit are in, tag and digest, in `scripts/in-playwright-image.sh` (`test/dependencies.test.ts`); Dependabot doesn't. The digest: `docker buildx imagetools inspect mcr.microsoft.com/playwright:v<ver>-resolute`.
- **One Bun version:** keep `packageManager`, `Dockerfile` `oven/bun:<ver>`, and `@types/bun` in sync (`test/dependencies.test.ts`). Check Debian release (`docker run --rm --entrypoint cat oven/bun:<ver> /etc/os-release`) and update the runtime stage when it moves.
- **Actions & mise tools:** pin Actions to full commit SHAs with version comment (`bun run lint:actions` rejects tags). Pin `actionlint`, `ffmpeg`, `hadolint`, `shellcheck`, `zizmor` in `mise.toml`+`mise.lock`: `mise up --bump && mise lock --platform linux-x64,linux-arm64,macos-arm64`.

## Known vulnerabilities

Dependabot's PRs are monthly, so look with every dependency change and before a release:

1. `bun audit` at the root, in `.infra/` and in `integrations/apps/raycast/` (each has its own lockfile); `bun audit --prod` shows what is not only for development.
2. `bun audit fix --dry-run`, then `bun audit fix`: it stays within the ranges already allowed. `git diff --stat` shows `bun.lock` alone. `--latest` crosses majors, so it follows the upgrade steps below.
3. No fix yet: `bun why <pkg>` names what brings it in. Say in the PR whether our code reaches the vulnerable part, and update or replace that parent. `minimumReleaseAge` holds a release back for its first day: wait for it.
4. Test, then `chore(deps): …` in a PR of its own, listing each package, its versions and where it comes from.

## Dependabot & upgrades

Monthly grouped minor/patch (separate majors) per ecosystem: root `bun`, `.infra/`, Raycast (`integrations/apps/raycast/`, own lockfile, `@raycast/*` together, verify `bun run build`), Actions, `Dockerfile` Bun.

1. Read changelogs across crossed versions.
2. Run `rg -i <package>` and include unblocked TODOs/workarounds/lint disables/limits on the same PR.
3. Note useful new features in the PR (do **not** adopt them; file wanted ones separately).
4. Package-specific checks (record in PR):
   - **`effect` or `@effect/*`, added, removed or upgraded:** `bun run vendor:effect` refreshes `repos/effect/`, the copy agents read ([repos/README.md](../../../repos/README.md)); commit it with the bump, also on Dependabot's branch. A test fails until it matches.
   - **Bun:** sync `packageManager`/`Dockerfile`/`@types/bun`/Debian base; revalidate suspicious `bun check`/`bun lint`/`bun fmt` diffs against `bunx --package typescript@<ver> tsc -p tsconfig.json --noEmit`, `bunx tsrs -p tsconfig.json --noEmit`, `bunx oxlint`, `bunx oxfmt` (never add those to `package.json`).
   - **Deferred Bun features:** report if `reactCompiler` (bundle vs render) or `bun pm cache pack`/`unpack` (install vs cache) become worthwhile.
   - **`.infra/`:** `bun update --cwd .infra && bun run lint:iac && bun --cwd .infra run plan`.
5. **Fix/manual:** lockfile guard → `bun add <member>@<ver>` (`-d` for devDeps) + `bun install`; Bun mismatch → sync pins; manual family → `bun update <member>... --latest` (`bun outdated`), majors in own commit; close superseded Dependabot PRs instead of patching.
6. **Verify:** `bun run test:unit && bun run lint` (+ `lint:iac` for `.infra/`/`Dockerfile`/`scripts/*.sh`, `lint:actions` for `.github/workflows/`, touched `test/e2e/<file>` for UI deps).
