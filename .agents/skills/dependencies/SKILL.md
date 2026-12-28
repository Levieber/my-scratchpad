---
name: dependencies
description: Decide whether this project should use a library, tool or service, and bring what it already uses up to date. Use when someone mentions one and asks if it is worth it, what we could take from it or how it compares, before adding a package for anything, and when upgrading a package, Bun, an action or a tool, answering a Dependabot pull request, fixing a known vulnerability, or when test/dependencies.test.ts fails.
---

# Dependencies

Each one is code that nobody here wrote or watches, and that everyone who runs Scratchpad runs too. Take what is worth that, and no more: often it is an idea, or one part.

- **Should we use it, or do we need one?** "Choose" below.
- **A newer version, or a Dependabot pull request?** "Upgrade".
- **`bun audit` found something?** "Fix a known vulnerability".

## Choose

Asked only for an opinion, change nothing in the branch: try things in a worktree you throw away, and end with step 5.

### 1. Write the need

One sentence: who has which problem today, and what covers it now. Look in the code, the open issues and the closed ones (`gh issue list --state all --search "<name>"`): it may have been tried, with a reason and a condition to look again.

**No need means no change,** however good the tool is. Say so, and still do step 2: an idea in it may answer a need we have.

### 2. List its parts

Judge the parts, not the tool. Read its documentation and its source, not only its front page, and list what it is made of: its library, its commands, its file format, its checks, its way of working. "Adopt it or not" is the wrong question when one part of five is good.

### 3. Pick one answer for each part

The first that meets the need:

1. **Nothing:** what we have is enough.
2. **What we already have:** Bun, the browser or a package in `package.json` does it. Search their documentation before saying that they don't.
3. **The idea:** a rule, a format or a kind of test, in our own code.
4. **A small version of our own,** when it is small, rarely changes, and a mistake in it is easy to see. Never for cryptography, or for a parser of what strangers send.
5. **A copy of the part,** when its licence allows it, with the credit it asks for.
6. **One part of the package, or only in development,** with a rule in `test/architecture.test.ts` that keeps it out of the rest.
7. **One place or one client first,** with what would make it spread, and what would make it go.
8. **All of it,** in place of what it overlaps. What it replaces is removed in the same series, so that there are never two ways for long.

Or **later,** with the condition that reopens it, such as a 1.0. "Later" without one is a no.

### 4. Try the ones that are close

On our real case, with our code. A list of features doesn't show what fails here.

1. Make a worktree to throw away: `git worktree add --detach .worktrees/try-<name> origin/main`, then `bun install` there. Its own setup command (`init`, `create`) runs only there too: it can rewrite files and send usage data.
2. Do the smallest real thing that could prove it wrong, for the option you prefer **and** for the next best.
3. Compare what decides, and only that:
   - **What it saves:** code we stop maintaining, or bugs it finds that our tests miss. Name them.
   - **What it costs whoever uses Scratchpad,** in size, start time or memory, when it ships in the app, `pad` or the server: load `performance` now, and measure it beside `main`. An estimate isn't a measurement.
   - **What it brings along:** `bun info <name>` for its own dependencies, `bun pm untrusted` for scripts it wants to run at install, `bun pm licenses --prod` for licences.
   - **Whether it works here:** under Bun, inside a compiled program, with the page's content security policy, and with telemetry off.
   - **Who keeps it:** releases in the last year, how many people make them, how it answered its last security problem, and whether its interface still changes.
   - **A service:** what data leaves the server, what whoever runs their own server has to sign up for, and what happens when it is down.
   - **How to leave:** how many files would import it. One is a good answer.
4. Note what you couldn't try. Then remove the worktree.

### 5. Recommend a mix

One line for each part: the answer, its reason, and the second-best option with why it lost. Say what you ran and what you only read. **The user decides,** before anything is added. Their decision and the reasons go in the issue or the pull request, not in a file here.

### 6. Add it

1. `bun add <name>`, with `-d` when nothing in `src/` imports it, in the folder it is for: `.infra/` and `integrations/apps/raycast/` have their own lockfile. Check the name letter by letter against the project's own site, since copies with a similar name are a common attack.
2. **Keep the exact version, and the age limit for releases** (`minimumReleaseAge` in `bunfig.toml`). Most malicious releases are found in hours. If it refuses one, take the version before it, or wait: never lower it.
3. **Leave install scripts off.** If it doesn't work without one, say in the pull request what the script does. Setting `trustedDependencies` replaces Bun's own list, so name every package that needs one.
4. **Import it in one place,** behind a function named after what we need, when more than one file would use it.
5. **Released together with one we have?** Add it to that family in `.github/dependabot.yml`.
6. Remove what it replaces, and load `check-change` before the pull request.

## Upgrade

More than a new number: a workaround can go, and something new can be worth it.

1. **See what there is:** `bun outdated`, in each folder with a lockfile. A `*` marks one held back by the age limit. A Dependabot pull request that needs more than its numbers changed is replaced by one of ours, which says so.
2. **Take the whole family.** Packages released together move together, or two copies of what they share are installed and disagree. `.github/dependabot.yml` lists the families, and `bun why <name>` says who else asks for one, and which versions it accepts. Look for members in the other folders too: `git grep -n '"<name>"' -- '*package.json'`.
3. **Read what changed in every version crossed,** not only the last: its releases or changelog, from the address in `bun info <name> repository`. When they say little, `bun pm diff <name>@<ours> <new>` shows the code, and `--stat` what it now depends on. Sort it into three lists:
   - **what breaks us:** search for each changed name in our code;
   - **what fixes something we worked around;**
   - **what is new.**
4. **Upgrade:** `bun update <name> <name> --latest`. One family for each commit, and a major version in a pull request of its own, so that each can be taken back alone.
5. **Remove what it makes unnecessary,** in the same pull request. Don't skip this: nobody comes back for it. `git grep -n -i "<name>" -- ':!repos' ':!*.lock' ':!CHANGELOG.md'` finds our workarounds, disabled rules, limits and notes about it. For each, take it out and see whether the tests still pass.
6. **Go through what is new** with the answers of "Choose", step 3. List only what meets a need we have, each with your advice: now, when it is small and removes code of ours, or an issue. The user picks, so beyond the workarounds of step 5, add nothing on your own.
7. **Check what it does, not only that it builds:** `bun run test:unit && bun run lint`, and the browser tests of the screens that use it. When it ships in the app, `pad` or the server, load `performance` now and measure it beside `main`. A test that had to change says why: the package's behaviour changed, and someone may notice.
8. **Say in the pull request:** each package with both versions, the three lists, what was held back and by what, and how to go back. Reverting is enough unless it wrote data in a new form: then load `risky-change` now.

**A failure in `test/dependencies.test.ts`** names what no longer agrees. "One copy of each dependency" lists the second copy and who brought it: move that family together, or go back to the version the other one accepts.

**Some need a step of their own:**

- **Effect:** `bun run vendor:effect`, in the same commit. It refreshes the copy of its guides and source in `repos/effect/`, which is where to read how the version in use works.
- **Bun:** it is also the linter, the formatter, the type checker and what `pad` is compiled with. Its version is in `package.json`, `@types/bun` and `Dockerfile`, whose comment says how to check the image's system. A finding that looks wrong after it: run the same check with the tool Bun has inside, through `bunx`, before changing code for it.
- **`playwright-core`:** the image in `scripts/in-playwright-image.sh`, with its digest.
- **`.infra/`:** `bun run lint:iac`, and it changes how the server is deployed: load `risky-change` now.
- **Raycast:** `bun run build` in `integrations/apps/raycast/`, and commit what it rewrites.
- **An action:** pinned to the commit of its release, with the version in a comment. **A tool in `mise.toml`:** the comment there has the command. Then `bun run lint:actions` or `bun run lint:iac`.

## Fix a known vulnerability

Look with every change of a dependency, and before a release.

1. **Look in each folder with a lockfile:** `bun audit` in the root, in `.infra/` and in `integrations/apps/raycast/`. `bun audit --prod` leaves out what is only for development.
2. **Say whether we reach it:** `bun why <name>` shows what brings it in. Does our code, or what we run in production, call the vulnerable part with something a stranger can send?
3. **Fix it:** `bun audit fix --dry-run`, then `bun audit fix`. It takes the lowest safe version that everyone who asks for it accepts. `--latest` goes past that: treat it as an upgrade, with the steps above.
4. **No fix yet?** Upgrade or replace what brings it in, or stop using the part. If we do reach it, tell the user at once, with what limits the harm meanwhile. If the fix was released today, the age limit holds it: say so, and let the user decide.
5. **In a pull request of its own,** with each package, both versions, what brings it in and whether we reached it.
