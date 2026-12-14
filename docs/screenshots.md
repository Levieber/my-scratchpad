# Screenshots

Two kinds, made the same way and kept in different places:

- **The README's** show the app as it is. They live in `docs/images/` on `main`, since they are documentation that changes with the code.
- **A pull request's** show what it changes. They live on the `assets` branch, never on `main`: a description needs them for as long as the PR is read, and the code never does.

Both come from a _scenario_ run by `scripts/screenshots.ts`. It seeds made-up notes through the API on a fresh in-memory server, opens each page in the system Chrome (`playwright-core`, as `test/e2e/` does; set `CHROME` if it isn't found), and saves PNGs at twice the viewport's size. Nothing touches a real scratchpad, so the same scenario gives the same pictures on any machine.

## A scenario

A module whose default export is a `Scenario` (`scripts/screenshots.ts`). It needs no imports, so it can live in a scratch folder:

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
    // Desktop, 1280×800, light.
    { name: "note", path: `/?note=${id}` },
    // The same, dark: the device's theme, as the app follows it.
    { name: "note-dark", path: `/?note=${id}`, dark: true },
    // A phone; `act` waits for what the picture must show.
    {
      name: "shared-phone",
      path: shared,
      width: 390,
      height: 844,
      act: (page) => page.getByRole("heading", { name: "Trip" }).waitFor(),
    },
    // `before` changes data between shots: revoke, then show the dead link. A `path` known only
    // after an earlier `before` can be a function, read when its shot starts.
    {
      name: "revoked",
      path: shared,
      before: (api) => api("DELETE", `/api/notes/${id}/share`),
      act: (page) => page.getByText("This link doesn't work").waitFor(),
    },
  ],
};
```

```sh
bun scripts/screenshots.ts path/to/scenario.ts path/to/out   # prints each file written
```

Look at every picture before using it: a shot taken before the page settled, or showing the wrong state, misleads more than none. Wait in `act` for the element the shot is about, never for a fixed time.

What makes a good set:

- **The change, in the states that matter**: before and after an action, empty and full, an error or a refusal. A visitor's view and the owner's, when they differ.
- **A phone (390×844) and a desktop (1280×800)**, and dark mode when the change has colors of its own. A change to layout or width goes from the smallest phone to a large monitor: 320×568 too when something folds or wraps, and 1920×1080 or 2560×1440 (`scale: 1`) when the frame or a column's width changes. The sizes, and what each catches, are in [design-system.md](design-system.md#screen-sizes).
- **Real-looking notes**: a few with tags, a checklist, a note by an agent (`api(..., "claude-code")`). Never a person's real data.
- **Short viewports for small things**: a dialog or a short page in 1280×800 is mostly empty space; lower `height` instead of cropping by hand.

## Prototypes

Issue prototypes can be built directly with the real design layer (`src/web/components/shell/`) and Warm Notebook tokens inside the dev workbench instead of ad-hoc static sketches:

1. Inspect existing primitives and their states at `/_dev/components` during `bun run dev`.
2. Copy `src/web/components/dev/prototypes/starter.tsx` to a new file under `src/web/components/dev/prototypes/`, build the screen with made-up data (never touching a real database), and register `{ slug, title, description, Component }` in `src/web/components/dev/prototypes/registry.ts` (set `frame: "fullscreen"` if the prototype renders its own `Workspace`).
3. Inspect it live at `/_dev/prototypes/<slug>` (or browse the index at `/_dev/prototypes`), and shoot it with `scripts/screenshots.ts` — no `seed` is needed, and appending `?bare=1` hides the workbench rail:

```ts
export default {
  shots: [
    { name: "proto-desktop", path: "/_dev/prototypes/starter?bare=1" },
    { name: "proto-dark", path: "/_dev/prototypes/starter?bare=1", dark: true },
    { name: "proto-phone", path: "/_dev/prototypes/starter?bare=1", width: 390, height: 844 },
  ],
};
```

Remove the temporary prototype entry once its feature ships.

## A busy workspace

`bun run screenshots:busy` shoots the app as a year of use leaves it: a rail, lists, boards and headers that hold far more than a scenario's few notes (`scripts/busy-screenshots.ts`, on the seed the busy tests use, `test/e2e/busy-seed.ts`). It writes to `dist/busy-screenshots/`, which git ignores and each run empties first.

Run it, and look at every picture, when a change touches the navigation, a list, a toolbar, a layout, a header or Home. The ones that show what the change does go in the pull request with the others, under `## Screenshots`. A screen the change adds gets a shot there.

## A pull request's

1. Write a scenario for the change, outside the repository (or in the git-ignored `dist/`), and run it.
2. Look at the pictures, and at the [busy workspace's](#a-busy-workspace) when the change touches a screen it shows.
3. `bun run pr:assets <png>...` commits them to the `assets` branch, in a folder named after the current branch (`--folder <name>` for another), pushes it, and prints an `<img>` line per file.
4. Put those lines in the description, in tables: one row per state, a column per viewport or per side (owner, visitor). Say in a line what each shows.

The `assets` branch shares no history with `main`, so it can't be merged by accident. Each upload is a new commit on top of the branch as the remote has it: another PR's folder is kept, this one's is replaced whole. Every link names the commit it was written in, so uploading again never changes what an earlier description shows. Nothing is deleted when a PR merges: old pictures cost little, and an old description keeps them.

`pr:assets` writes with git's plumbing (`hash-object`, `mktree`, `commit-tree`), so the working tree and the checked-out branch are untouched. It pushes, so run it only when the user has asked for the PR or its screenshots, or while implementing or filing an issue ([implementing.md](implementing.md), [issues.md](issues.md)).

## The README's

`bun run build:screenshots` runs `scripts/readme-screenshots.ts`, the README's scenario, into `docs/images/`. Run it again when a change shows in one of its pictures, look at what changed, check that each description (`alt`) in the README still fits, and commit the PNGs with the change that caused them. An issue that changes one says so in its Done when ([issues.md](issues.md#the-readmes-pictures)). A change that adds a screen worth showing adds its shot to the scenario and its picture to the list below. The README shows `app.png` (with `app-dark.png` for a reader in dark mode, through `<picture>`), then a gallery: `pages.png`, `links.png`, `history.png`, `board.png`, `agents.png`, `agents-phone.png`, `phone.png` and `shared.png`. The gallery's are shot at `scale: 1`: shown about 420 px wide, twice the pixels would only make the repository heavier.
