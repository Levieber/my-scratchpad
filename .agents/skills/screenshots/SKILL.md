---
name: screenshots
description: Capture, visually inspect, and upload PWA screenshots for a pull request description or rebuild the README gallery. Use when a PR changes what the PWA shows, when the user asks for screenshots or to "show" a change, or when README screenshots need rebuilding.
---

# Screenshots

Capture, inspect, and publish PWA screenshots via `scripts/screenshots.ts` (seeds made-up notes on an in-memory server and shoots them in system Chrome via `playwright-core` at 2× by default; set `CHROME` if not found; never touches a real scratchpad). For dev-only UI prototypes (`/_dev/prototypes`), load the `prototype` skill; for video recordings and frame inspection, load the `videos` skill.

## 1. Write a scenario (outside the repo or in `dist/`)

Create a temporary `.ts` module whose default export is a `Scenario` (`scripts/screenshots.ts`) — **never commit a PR scenario**. It needs no imports:

```ts
export default {
  // Through the API, as `human` unless an author is given. Returns what the shots need.
  async seed(api) {
    const note = await api("POST", "/api/notes", { body: "# Trip\nSee [[Packing list]]." });
    await api("POST", "/api/notes", { body: "# Packing list" }, "claude-code");
    const { share } = await api("POST", `/api/notes/${note.id}/share`);
    return { id: note.id, shared: share.path };
  },
  shots: ({ id, shared }) => [
    { name: "note-1280", path: `/?note=${id}` },
    { name: "note-1280-dark", path: `/?note=${id}`, dark: true },
    {
      name: "shared-phone",
      path: shared,
      width: 390,
      height: 844,
      act: (page) => page.getByRole("heading", { name: "Trip" }).waitFor(),
    },
    {
      name: "revoked",
      path: shared,
      before: (api) => api("DELETE", `/api/notes/${id}/share`),
      act: (page) => page.getByText("This link doesn't work").waitFor(),
    },
  ],
};
```

- Shot fields: `name`, `path` (string or function when resolved after an earlier `before`), optional `width`/`height` (default `1280×800`), `dark`, `scale` (default `2`; **use `scale: 1` for 1920/2560 px**), `before(api)` (mutate data before shot), `act(page)`.
- Scenario `token`: an optional test bearer token for shooting the sign-in screen and Account & access › Devices (make one up, never a real one). `api` sends it; each shot's page starts signed out, so sign in from `act`. Sessions pile up across shots: delete them in `before` (`GET` then `DELETE /api/sessions/:id`).
- **Never wait a fixed time**: wait in `act` for the exact element the shot is about.
- Use realistic made-up notes (tags, checklists, an agent note via `api(..., "claude-code")`). **Never use real user data.**
- Lower `height` for small dialogs or short screens instead of cropping manually.

## 2. Choose states and viewports

- Cover every meaningful state: before/after action, empty, full, error/refusal, owner vs visitor when they differ.
- Standard pair: phone (`390×844`) + desktop (`1280×800`), plus dark mode when colors change.
- For layout/width/folding changes: include `320×568` (smallest phone) and `1920×1080` or `2560×1440` (`scale: 1`). See `design-audit` for what each size catches.

## 3. Capture screenshots

```sh
bun scripts/screenshots.ts <scenario.ts> <out-dir>
```

- Also run the **busy workspace** capture (`scripts/busy-screenshots.ts`, using `test/e2e/busy-seed.ts`) whenever touching navigation, lists, toolbars, layouts, headers, or Home:

  ```sh
  bun run screenshots:busy   # clears and writes git-ignored dist/busy-screenshots/
  ```

  Add a shot to `scripts/busy-screenshots.ts` when introducing a new top-level screen.

## 4. Visually inspect EVERY PNG (mandatory)

- Open and inspect **every generated PNG** before uploading or citing it.
- Re-shoot if the page had not settled, shows a loading/wrong state, clips text, or overlaps controls.

## 5. Upload PR screenshots (`assets` branch)

- Run only when the user asked for the PR/screenshots or under `ship-change` / `create-issue` (this pushes to the orphan `assets` branch using git plumbing without touching your working tree or current branch; each upload replaces this folder while keeping other PRs' folders and pinning links to the commit SHA):

  ```sh
  bun run pr:assets <png>...                 # folder = current branch
  bun run pr:assets --folder <name> <png>... # custom folder (e.g. issue-prototypes)
  ```

- Put the printed `<img>` lines in Markdown tables under `## Screenshots` (last section of the PR): one row per state, columns per viewport or side, with a one-line caption explaining what each shows. Include relevant busy-workspace shots when applicable.

## 6. Rebuild README screenshots (when a visual change affects them)

The README gallery lives in `docs/images/` on `main` (`app.png`, `app-dark.png`, plus `scale: 1` gallery shots `pages.png`, `links.png`, `history.png`, `board.png`, `agents.png`, `agents-phone.png`, `phone.png`, `shared.png`). When a change alters anything pictured there (or adds a screen worth showing in `scripts/readme-screenshots.ts` and `README.md`):

```sh
bun run build:screenshots
```

1. Open and inspect every changed PNG in `docs/images/`.
2. Check that every `alt` description in `README.md` still accurately describes its image.
3. Commit the updated `docs/images/*.png` on the same branch.
