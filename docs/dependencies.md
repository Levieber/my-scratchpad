# Dependencies

How dependencies are pinned, how updates arrive, and how to upgrade without breaking the build. The
settings live in `package.json`, `bunfig.toml` (and `.railway/bunfig.toml`) and
`.github/dependabot.yml`; each carries a comment with its reason. `test/dependencies.test.ts` checks
the rules below that a file can show.

## How versions are held

- **Exact versions.** Every dependency is pinned (`exact = true` in `bunfig.toml`, and the test fails
  on a range), so the lockfile changes only when someone decides it should.
- **A release must age** a day before `bun install` takes it (`minimumReleaseAge`), so a compromised
  publish has time to be pulled first. Dependabot waits longer (its `cooldown`), so what it proposes
  installs.
- **Few runtime dependencies.** A new one has to earn its place: `effect` replaced a stack of them
  (`docs/effect.md`). knip (`bun run lint`) fails on one nothing imports.
- **`sigstore` is the one runtime dependency `pad` carries for its own safety**: `pad update` uses it to check a release's attestation (`src/cli/attestation.ts`, `docs/releases.md`). It is loaded only by that command.
- **One test runner.** Everything runs under `bun test`. A test tool that needs another runner (Vitest, Vite, Node) or bundles its own TypeScript stays out; property tests use `fast-check` directly.
- **Test tools are devDependencies, and stay out of `src/`.** `@ui-sdk/core` is one only for its
  checker (`@ui-sdk/core/testing`'s `checkPattern`, which the e2e tests bundle and run in the real
  browser, `test/e2e/a11y.ts`): it has no dependencies of its own and needs no other runner. Nothing
  in `src/` imports it (`test/architecture.test.ts` fails if something does); the library itself is
  reconsidered at its 1.0. It is a beta, so its exact pin matters more than most: a bump that
  changes what the checker reports shows in `test/e2e/patterns.test.ts`.
- **No install scripts.** Bun runs a dependency's lifecycle scripts only when `trustedDependencies` in
  `package.json` names it; nothing does today (`bun pm untrusted` lists the candidates). Trusting one
  is a decision for the pull request that needs it.
- **One Bun.** `packageManager` in `package.json` names the Bun that CI installs (`oven-sh/setup-bun`
  reads it), and the `Dockerfile` builds production with the same one; the test fails when they differ.
  Locally, use that version or a newer patch.
- **GitHub Actions by commit.** A workflow names an action by its full commit, with the release in a
  comment, since a tag can be moved to other code. Dependabot bumps both; `bun run lint:actions` fails
  on a tag.
- **Checkers that aren't npm packages** (actionlint, hadolint, shellcheck, zizmor) are pinned in
  `mise.toml`, with their checksums in `mise.lock`. Dependabot isn't set up for them: `mise up --bump`,
  then `mise lock --platform linux-x64,linux-arm64,macos-arm64`.

## How updates arrive

Dependabot opens the pull requests, monthly, and CI checks them like any other. Each ecosystem gets
its own: the app's packages (`bun`, at the root), the Railway IaC DSL in `.railway/` (its own
lockfile; CI installs and checks it), GitHub Actions, and the Bun image the `Dockerfile` builds
from.

Minor and patch updates are grouped into one pull request per ecosystem, so a month of releases is one
review. Majors stay apart, since each can break things on its own.

`repos/effect` is not a dependency: it's upstream source vendored for reference, and nothing updates it.
When an `effect` major lands, refresh it to the same release so the examples agents read match the API
the code uses.

## Families that move together

Some packages are released together and only work together: `effect` and `@effect/*`; `react`,
`react-dom` and their types; `@tanstack/*`; `tailwindcss` and `@tailwindcss/*`; `oxlint` and
`tsrs`. Bumping one member alone fails in one of two ways:

1. **A peer or pinned range breaks.** One member declares another with an exact version, or a range
   narrower than the next release (`@tailwindcss/node` depends on `tailwindcss` exactly;
   `@effect/platform-bun` wants `effect` at its own major). Bun then installs a second copy
   for the member that asked, which is the next failure.
2. **The shared core is duplicated.** The bumped member needs a newer copy of what the family shares,
   Bun nests one under it, and leaves the other members on the copy already in the lockfile. Nothing
   fails at install, but two copies of `effect` or `react` split their state, and a value from one is
   typed against the other, so the type check rejects code several layers from the cause.

Each family has a group in `.github/dependabot.yml`. Minor and patch updates already travel together
in the catch-all; the family group keeps a major update in one pull request too.

**When you add a dependency**, check whether it belongs to a family already in the manifest: it does
when it shares an npm scope with one and depends on the same package from that scope, or when either
declares the other as a peer or exactly. `bun why <package>` shows who depends on what. If it does,
add it to that family's group, or make a new one.

### The lockfile guard

`bun test` checks that `bun.lock` holds one copy of each direct dependency and of each package
something declares as a peer. A second copy is the symptom of a family member moved alone, and the
failure names it (`<member>/<package> → <package>@<version>`), which a type error several layers away
does not. It also catches what no group can prevent: a security update bumps only the vulnerable
package. Duplicates of anything else (two copies of a small transitive helper) are left alone.

## Upgrading

### Validating an upgrade

Green checks say the code compiles and the tests pass, not that nothing else moved. For any upgrade,
Dependabot's or by hand, and say in the pull request what was checked:

1. **Read the changelog** of every version crossed: breaking changes, changed defaults, deprecations.
2. **Collect what was waiting for it.** Search the repository for the package's name (`rg -i <name>`):
   a TODO, a workaround, a lint disable or a documented limit that the release fixes goes in the same
   pull request.
3. **Suggest what's new**: the features added in those versions that could help here, what each would
   replace or make possible, and where; or that none apply. They are suggestions: the upgrade doesn't
   adopt them, and a wanted one gets its own issue.
4. **Run the package's own check**, where it has one:

| Package           | Check                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------- |
| `tsrs`            | It agrees with the compiler it ports (below).                                           |
| Bun               | The image's Debian release (By hand, step 5).                                           |
| `.railway/`'s DSL | `railway config plan` shows whether it changes what would be applied (By hand, step 4). |

A package whose upgrade needs a check of its own gets a row here.

#### `tsrs` against `tsc`

`tsrs` is the only type check (through `bun run lint`), and it is a port. `bunx tsrs --version` prints
the TypeScript version it ports; run `bunx --package typescript@<version> tsc -p tsconfig.json
--noEmit` and `bunx tsrs -p tsconfig.json --noEmit` and expect the same findings. `typescript` is not
added to the manifest.

`--fast` (or `TSRS_FAST=1`, which `oxlint` passes on) is quicker but may differ from `tsc`, so compare
without it. `bun run lint` leaves it off: on a project this size it saves too little to matter.

### Reviewing a Dependabot pull request

- **The lockfile guard fails.** A family member moved without the rest. On the pull request's branch,
  bump the rest of the family to the same release (`bun add <member>@<version>`, devDependencies with
  `-d`), then `bun install` and commit the lockfile.
- **The Bun versions differ.** Dependabot moved the `Dockerfile`'s image. On its branch, set
  `packageManager` to the same version, and `@types/bun` too if it is published, so the types match the
  runtime. Check the image's Debian release as in step 5 below.
- **A major update.** Read its release notes before merging: green CI says the code compiles and the
  tests pass, not that behaviour the tests don't cover is unchanged.
- **Closing beats patching.** When a pull request is superseded by a manual upgrade, close it;
  Dependabot rebases or recreates what is still outdated on its next run.

### By hand

1. Upgrade a family as one step, every member to the same release: `bun update <member>... --latest`,
   or `bun outdated` to see what's behind.
2. Run the checks: `bun test && bun run lint`. The lockfile guard runs with the
   tests.
3. A major update gets its release notes read and its own commit, so a revert stays small.
4. For the Railway DSL, run `bun update --cwd .railway` and check it with
   `bun run lint:iac`; `railway config plan` shows whether the new DSL changes what
   would be applied (`docs/deployment.md`).
5. A new Bun: bump the `Dockerfile`'s image and `packageManager` together, and `@types/bun`. The
   image's runtime stage is the Debian release the `oven/bun` image is built on
   (`docker run --rm --entrypoint cat oven/bun:<version> /etc/os-release`): move it when that moves.
