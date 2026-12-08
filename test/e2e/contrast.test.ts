// Contrast, measured as the browser paints it (test/e2e/a11y.ts), on the list, a note and
// Settings, in light and dark: text at least 4.5:1, and a control's edges, the fill or edge that
// shows its state, and the focus ring at least 3:1 (WCAG 1.4.3, 1.4.11).
import { expect, test } from "bun:test";

import { type Contrast, contrastProblems } from "@test/e2e/a11y";
import { describeE2E, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const KINDS: Contrast[] = ["text", "edges", "states", "rings"];

const measure = async (page: Page) => {
  // Keyboard focus, as the rings are measured on what a key would focus.
  await page.keyboard.press("Shift");
  const found: Record<string, string[]> = {};
  for (const kind of KINDS) found[kind] = await contrastProblems(page, kind);
  return found;
};

const none = Object.fromEntries(KINDS.map((k) => [k, []]));

describeE2E("contrast", () => {
  const app = useApp();

  for (const scheme of ["light", "dark"] as const)
    test(`in ${scheme}: the list, a note and Settings`, async () => {
      const note = await app.api.create({
        title: `Contrast ${scheme}`,
        body: "Some text, a [link](https://example.com).\n\n- [ ] to do\n- [x] done",
        tags: ["contrast", "status:todo"],
        kind: "reference",
      });
      await app.api.saveView({ name: `View ${scheme}`, query: "#contrast" });
      await app.api.update(note.id, { body: "Changed." }, "someone-else");
      const page = await (await app.context(1280)).newPage();
      await page.emulateMedia({ colorScheme: scheme });

      await page.goto("/");
      await page.getByRole("navigation", { name: "Notes" }).waitFor();
      expect({ screen: "list", ...(await measure(page)) }).toEqual({ screen: "list", ...none });
      // A search, with the chips it adds (Save this search; a board's Columns).
      await page.goto("/?q=Contrast&layout=board");
      await page.getByRole("button", { name: "Save this search" }).waitFor();
      expect({ screen: "search", ...(await measure(page)) }).toEqual({ screen: "search", ...none });

      await page.goto(`/?note=${note.id}`);
      await page.getByPlaceholder("Title").waitFor();
      expect({ screen: "note", ...(await measure(page)) }).toEqual({ screen: "note", ...none });
      await page.getByRole("button", { name: "History", exact: true }).click();
      await page.getByRole("tab", { name: "Read" }).waitFor();
      expect({ screen: "history", ...(await measure(page)) }).toEqual({
        screen: "history",
        ...none,
      });

      await page.goto("/settings");
      await page.getByRole("heading", { name: "Data" }).waitFor();
      expect({ screen: "settings", ...(await measure(page)) }).toEqual({
        screen: "settings",
        ...none,
      });
    }, 30_000);
});
