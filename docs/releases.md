# Releases

A release is a version number, a changelog entry and `pad` for four systems, published on [GitHub Releases](https://github.com/Levieber/my-scratchpad/releases). The server and the PWA don't wait for one: every merge to `main` deploys to Railway ([deployment.md](deployment.md)). A release gives a version and binaries to what is already live.

## How a release is made

1. **Pull request titles are the changelog.** They are Conventional Commits ([`.agents/skills/ship-change/SKILL.md`](../.agents/skills/ship-change/SKILL.md)) and become the commits on `main`. [release-please](https://github.com/googleapis/release-please-action) reads them after each merge and keeps one **release pull request** open, holding the next version (in `package.json`, `.release-please-manifest.json`) and its notes (`CHANGELOG.md`). `always-update` has every merge refresh it, one that adds no line to the changelog too, so its checks are always those of the latest `main`.
2. **The changelog** lists `feat` (Features), `fix` (Bug Fixes) and `perf` (Performance), each as `**scope:** title` with a link to its pull request, so the part that changed (`web`, `cli`, `mcp`, `server`) shows. What someone has to do after updating comes first ([below](#release-notes-beyond-the-title)). `docs`, `test`, `ci`, `build`, `chore` and `refactor` stay out (`release-please-config.json`).
3. **The maintainer merges the release pull request.** release-please tags `v<version>` and makes a _draft_ release with the notes.
4. **`.github/workflows/release.yml` builds and checks it**, on each system's own runner: Linux x64 and arm64, macOS arm64, Windows x64. Each binary runs `scripts/smoke-release.ts`: `pad --version` says the release's version, then it adds, reads and lists a note on a `pad serve` of its own, and `pad mcp` lists its tools. One failure and nothing is published.
5. **It signs and publishes.** The files and `SHA256SUMS` get a keyless signature (Sigstore, through GitHub's OIDC identity), recorded as a GitHub artifact attestation; then the draft is published with the files. There is no key to store, rotate or leak.

A run that fails after step 3 leaves the draft: fix the cause and run the workflow again from the Actions tab (_Run workflow_, with the tag).

## Which type a documentation change takes

The type follows who notices the change, not the kind of file. What the app serves or `pad` prints reaches people, and whoever runs `pad serve` has it only from a release:

| What changed                                                                       | Title                           | In the changelog |
| ---------------------------------------------------------------------------------- | ------------------------------- | ---------------- |
| A new guide or page in the app's documentation (`src/modules/docs/server/manual/`) | `feat(docs): …`                 | yes              |
| A wrong or missing explanation there, in `/openapi.json` or in `/llms.txt`         | `fix(docs): …`                  | yes              |
| The help of a `pad` command                                                        | `fix(cli): …` or `feat(cli): …` | yes              |
| `docs/`, `AGENTS.md`, skills, comments, the README                                 | `docs: …`                       | no               |

A page that explains a feature goes in the feature's pull request, under its title.

## Release notes beyond the title

The changelog line is the pull request's title. When that isn't enough, because someone upgrading has to do something, the description has a `## Release note` section holding a block that release-please reads **instead of** the title and description:

```
BEGIN_COMMIT_OVERRIDE
feat(web)!: <the title>

BREAKING CHANGE: <what changes for whoever upgrades, and what they have to do>
END_COMMIT_OVERRIDE
```

- The first line repeats the title, `!` included, since it replaces it.
- **When nothing breaks**, but someone has to do something to get what is new, leave out the `!` and the `BREAKING CHANGE:` line. After the title and a blank line, write `upgrade: <what to do>`, with a blank line between one and the next: each is a line of **After updating**, the first part of the notes. release-please sorts them by the alphabet, so each has to stand on its own. It is no type for a title.
- Keep the markers plain (not inside an HTML comment) and keep the header line and `BREAKING CHANGE:` line unwrapped (a hard line break mid-header prevents release-please from parsing the override).
- The `BREAKING CHANGE:` text is listed under **BREAKING CHANGES**. A change that breaks nothing and asks nothing of anyone needs the block only for a `Release-As` footer ([Changing the version](#changing-the-version)), or to correct a line that a later pull request made wrong before the release: edit the merged pull request's description, ending the line with its `(#<number>)` to keep the link. The next run of the release workflow on `main` picks it up.
- Write the two marker words nowhere else in a description: release-please takes what is between them, wherever they are.
- A plain footer would have to end the description, where the screenshots are.

## When to cut a release

Because Railway deploys on every merge to `main`, a release is for `pad` binary users (`pad update`), self-hosters reading `CHANGELOG.md`, and marking a known-good version. Cut a release (merge the open release PR) when:

- **A planned series or milestone finishes**, so the changelog and binaries ship the whole group together rather than half a feature.
- **`pad` or the API gets a user-facing or breaking change (`feat!:` / `fix!:`)** that `pad update` users or self-hosters need to pick up, especially one with upgrade notes.
- **A security or important bug fix** lands that affects self-hosters or `pad` binaries right away (if no `feat:` or breaking `!` commit is unreleased, this cuts a patch like `0.6.0` → `0.6.1`; cutting it before starting new features keeps it a clean patch).
- **Several user-visible changes have accumulated** in the release PR and no closely related PR is right behind them.

Hold off when:

- **A planned series is still in flight** (more PRs in the same series are next), unless an urgent security or `pad` fix can't wait.
- **The latest deploy isn't verified healthy yet** — never tag a broken `main`.
- **Only internal changes landed** (`docs`, `test`, `ci`, `chore`, `refactor`), which don't appear in the changelog or change `pad`.

**README images** (`docs/images/`) are refreshed just before a release, in a `docs:` pull request of their own, so they match the version people download and feature pull requests carry no changed PNGs. Do it when a screen the README shows looks different; sooner when an image misleads (a control that is gone) or after a redesign. Skip it for a change nobody would see at the README's size. How: [`.agents/skills/screenshots/SKILL.md`](../.agents/skills/screenshots/SKILL.md).

Only the maintainer merges the release pull request. When opening a pull request, agents note under `## Notes` whether this is a good point to merge the release PR once it lands (or why to hold off), and never merge or auto-merge the release PR themselves.

## Setting it up (once)

GitHub doesn't run CI on a pull request opened with a workflow's own token, and `main` requires CI. So release-please opens its pull request with a token of the maintainer's:

1. Create a fine-grained personal access token limited to this repository, with _Contents_ and _Pull requests_ read and write.
2. Add it as the repository secret `RELEASE_PLEASE_TOKEN` (Settings › Secrets and variables › Actions).

## What the version means

One version for everything, since the PWA, `pad` and the MCP server live in one package and ship together. It is written once, in `package.json`; `pad --version`, the MCP server, `/openapi.json` and Settings › About read it (`src/shared/domain/version.ts`).

While it is `0.x`, a feature or a breaking change raises the middle number and a fix the last (`0.3.1` → `0.4.0` → `0.4.1`). A breaking change is marked `!` in its title and shows under **BREAKING CHANGES** in the changelog. `1.0` is the maintainer's to call.

## Changing the version

Nobody edits `version` in `package.json` or `.release-please-manifest.json` by hand, and an ordinary pull request never touches them: the release pull request is the only thing that bumps them, together, from the commit titles since the last release. They must stay equal (`test/releases.test.ts`).

To force a version (the `1.0` the maintainer calls, say), put a `Release-As: 1.0.0` footer in the body of a commit that reaches `main`, for example an empty one in a pull request, or in the [commit override block](#release-notes-beyond-the-title) of a pull request's description; release-please then proposes exactly that version.

## Installing `pad`

Download the file for your system from the [latest release](https://github.com/Levieber/my-scratchpad/releases/latest), make it executable and put it on your `PATH`; [`pad update`](#updates) keeps it current after that.

| System                | File                  |
| --------------------- | --------------------- |
| Linux (x64)           | `pad-linux-x64`       |
| Linux (arm64)         | `pad-linux-arm64`     |
| macOS (Apple silicon) | `pad-macos-arm64`     |
| Windows (x64)         | `pad-windows-x64.exe` |

```sh
# Linux (x64) — replaces atomically even while pad mcp runs
cp pad-linux-x64 ~/.local/bin/pad.new && chmod 755 ~/.local/bin/pad.new && mv ~/.local/bin/pad.new ~/.local/bin/pad

# Linux (arm64)
cp pad-linux-arm64 ~/.local/bin/pad.new && chmod 755 ~/.local/bin/pad.new && mv ~/.local/bin/pad.new ~/.local/bin/pad

# macOS (Apple silicon)
install -m 755 pad-macos-arm64 ~/.local/bin/pad

pad --version
```

On Windows, put `pad-windows-x64.exe` in a folder on your `PATH` and rename it `pad.exe`.

The first run shows a warning, since the programs have no Windows or macOS certificate (those cost money every year):

- **Windows** says "Windows protected your PC": choose More info → Run anyway.
- **macOS** says it can't verify the developer: choose System Settings → Privacy & Security → Open Anyway, or run `xattr -d com.apple.quarantine pad-macos-arm64` before installing it.

What proves where a file came from is the release's own signature, which `pad update` checks.

To check a download by hand with the [GitHub CLI](https://cli.github.com):

```sh
gh attestation verify pad-linux-x64 --repo Levieber/my-scratchpad \
  --signer-workflow Levieber/my-scratchpad/.github/workflows/release.yml
sha256sum --check --ignore-missing SHA256SUMS
```

## Updates

`pad` checks GitHub every 4 hours (retrying after 15 minutes on failure), caches the latest tag, and prints one line on stderr with its version and release page whenever a newer release is known. `PAD_NO_UPDATE_CHECK=1` turns it off. It never runs in `pad serve` or `pad mcp`, and never fails a command.

`pad update` installs it, and only then; nothing replaces the program otherwise. It:

1. reads the latest release and stops when `pad` is already current;
2. downloads the file for this system and `SHA256SUMS`;
3. checks each one's **GitHub artifact attestation**: a Sigstore signature, whose certificate must name this repository's `release.yml` running on `main` (pinned in `src/shared/domain/release.ts`, with the digest the attestation is about), checked by `sigstore` (`src/cli/attestation.ts`);
4. checks the file against `SHA256SUMS`;
5. replaces the running program (on Windows the old file is moved to `pad.exe.old`, since a running program can't be overwritten, or beside it while an agent's open session still runs that one; a later update removes them), and prints the release notes.

Any step failing stops the update with the reason and leaves `pad` as it was.

Coding agents start `pad mcp`, so they get the new server when their sessions restart. `pad agent list` says whether the skill and instructions written for them earlier differ from what the new `pad` would write; `pad agent add <name>` refreshes them ([agents.md](agents.md)).

## Upgrading

**`pad`.** Run `pad update`, or download the file from the release and replace the old one. `pad` and the server are separate: a `pad` newer than its server works with what the server's API has, and an unknown field is ignored; update the server by deploying (Railway does on every merge; a self-hosted one by pulling and restarting).

**A server.** Deploy the newer commit. Its version is in `GET /api/health` (the commit) and Settings › About (the version).

**What a `0.x` bump may break.** Any bump may change what a client or the API sends; a breaking one says so under **BREAKING CHANGES** in `CHANGELOG.md`. Read the entries between the version you run and the one you move to.

**Which versions change stored data.** One that adds a migration (`src/app/storage/migrations.ts`) writes the new schema when the server starts, and the old code can't always read it back. Before moving a server to such a version, back up **all accounts** — run `pad backups run` when a backup bucket is configured, or copy `pad.db` (with its `-wal` file, or stopped) when self-hosted without one (`pad export --deleted <file>` backs up only the signed-in account; see [`.agents/skills/risky-change/SKILL.md`](../.agents/skills/risky-change/SKILL.md)). To see whether a range adds one:

```sh
git diff <from-tag> <to-tag> -- src/app/storage/migrations.ts
```

**Going back.** `pad`: download the previous release's file and replace the program by hand (`pad update` only goes forward). A server: deploy the previous commit. A migration stays applied, so the older code must run on the newer schema; if a release added one and that fails, restore every affected account from backup (`src/modules/docs/server/manual/en/backups.md` covers one account and a whole server).
