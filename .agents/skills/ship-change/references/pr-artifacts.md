# Pull request artifacts

Reference for step 4 of [ship-change](../SKILL.md). An artifact is a Markdown or HTML document in a PR's **Artifacts** tab, tied to a commit. Use one when it lets the reviewer see something the diff and a short description can't; a small PR needs none.

| To show                                                                     | Format                                                                                                    |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Screens, before/after, a recorded flow                                      | `.md` with images and videos ([screenshots](../../screenshots/SKILL.md), [videos](../../videos/SKILL.md)) |
| A flow, states, a schema or data shape, who calls whom                      | `.md` with a `mermaid` block, or `.html` with inline SVG when the layout matters                          |
| Measurements: benchmark, bundle size, coverage, query plans                 | `.md` table with the command that produced it; `.html` for a chart                                        |
| A risky change's rehearsal: steps, counts per account, revert plan          | `.md`; the conclusion stays in `## Risk`                                                                  |
| Something to try or explore: options side by side, an annotated walkthrough | `.html`                                                                                                   |

```sh
gh extension install github/gh-pr-artifact       # once
bun run pr:artifact <pr> <report.md|page.html>   # publish, or add a version under the same file name
gh pr-artifact list <pr> --commit all            # what is there; `edit --restore-version` undoes an update
```

- **One subject per file, named for it** (`screenshots.md`, `sign-in-flow.html`): the file name is the artifact's name, and its format can't change later. Keep the files outside the repo or in `dist/`.
- **Markdown:** local images and videos it shows are uploaded with it.
- **HTML:** nothing is uploaded with it, so styles, scripts and images go inside the file (`<style>`, inline SVG, `data:`). Make it readable in light and dark, and at phone width.
- **The description stands alone:** it keeps the summary, decisions and risk, and links the artifact instead of repeating it. GitHub has artifacts in public preview.
- **Keep it true:** publish again after a push that changes what it shows. Open it once (`gh pr-artifact view <pr> <n> --web`, or ask the user to) before relying on it.
- **Made-up data only:** never real notes, tokens, or anything from a production account.
