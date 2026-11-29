# Agent workflow: issues to merged pull requests

How an agent (Claude Code, usually under `/goal`) works through the issue backlog on its own: one issue, one branch, one pull request, merged by GitHub when CI passes. Merging to `main` deploys to Railway, so the rules below put the data first: a bug may ship and be fixed in the next pull request; lost notes can't.

## The queue

- **Which issues:** open issues labelled `agent-ready` and not `needs-decision`, in the build order the series lists at the bottom of each issue (lowest first when there's no list).
- **Backups first:** while the scheduled backups (#22) aren't running, take #22 before any issue that needs a migration.
- **Dependencies:** an issue that names another as a dependency ("depends on #23", "do this before …") waits until that one is merged. Skip it and take the next.
- **Done:** the queue is empty when no open `agent-ready` issue is left without `needs-decision`.

## One issue

1. Branch from the latest `main`: `issue-<number>-<short-slug>`.
2. Read the issue: its **Done when** list is the contract, **Decided** and **Keep** are not to be reopened, and a **Prototype** shows the intended screen (sample data; layout may be revised later, so follow it without polishing).
3. Turn each done criterion into a test first (unit, API or `test/e2e/`), watch it fail, then implement until it passes. A criterion that can't be tested is said so in the pull request.
4. Before pushing: `bun test`, `bun run lint` and `bun run typecheck` all pass locally.
5. Open the pull request with `Closes #<number>`, the done criteria ticked (or the ones left open, and why), and screenshots for anything the PWA shows (the `screenshots` skill).
6. Turn on auto-merge with the **squash** method (`gh pr merge --auto --squash`), so each issue lands on `main` as one commit carrying the PR's title and `Closes #<number>`, and a revert undoes exactly one issue. GitHub merges it once CI (`check`) passes; the agent doesn't merge by hand and never pushes `main`.
7. If CI fails, fix it on the same branch. After the merge, check the deploy is healthy (`/api/status` answers 200); if it isn't, open a pull request that reverts the change, with auto-merge on.
8. Tick the done criteria in the issue and move to the next one.

## Data comes first

Every rule here is about not losing notes, views, history or the person's settings.

- **Migrations only add.** A migration may create tables and indexes, add columns with defaults, and copy data into new places. It never drops a table or column, deletes rows, or rewrites data in place; a rename is an added column plus a copy, with the old one left in place. Never edit a migration that has shipped (see "Storage and migrations" in [architecture.md](architecture.md)).
- **No migration ships without backups.** Until the scheduled backups (#22) are running, a pull request that adds a migration isn't set to auto-merge: label its issue `needs-decision` and say so in a comment. Once backups run, the pull request says when the last backup was taken.
- **Deletes stay recoverable.** Code that removes data a person made goes through the trash (#21) once it exists, and is never written as a permanent delete without the issue asking for it.
- **The export keeps working.** A change to what is stored also changes the export format and import ([export-format.md](export-format.md)), with a test that exports, imports and compares.
- **Production is read, not written.** The agent never changes the live database, the volume or Railway's configuration by hand. Infrastructure the issue needs (a bucket, a variable) is described in the pull request; if it needs credentials the agent doesn't have, it stops (below).

## When to stop and ask

Comment on the issue, add `needs-decision`, and move to the next issue when:

- the issue leaves a choice open that changes what the person gets, or a decision in it can't be built as written;
- the work needs credentials or access the agent doesn't have (Railway, a bucket, a secret);
- a migration would have to remove or rewrite data;
- the same CI failure comes back after three fixes.

The comment says what was done, what is blocking and the options seen, so the person can answer in one reply.

## Running it

In Claude Code, in this repository, in auto mode:

```text
/goal Work through the open issues labelled agent-ready, following docs/agent-workflow.md: one pull request per issue with auto-merge on, merged by CI. Done when no open agent-ready issue is left without needs-decision, shown by listing the open agent-ready issues and their labels. Never push main, never merge by hand, never write a migration that removes or rewrites data.
```

A run spans many turns and may pause on usage limits; it picks up when they reset. `/goal` shows its progress, and `/goal clear` stops it.

## What the repository needs

GitHub settings the workflow relies on, set on 2026-11-29 (an agent's token can't change them, so check them here if the workflow misbehaves):

- **Allow auto-merge** (Settings › General › Pull Requests).
- **Squash merging allowed, its default message "Pull request title and description"**, beside merge commits for the maintainer's own curated pull requests; rebase merging stays off (it drops commit signatures).
- **`main` is protected** (Settings › Branches): the status check `check` must pass before merging; force pushes and deletion are blocked; admins can still bypass, so the maintainer can push `main` directly.
