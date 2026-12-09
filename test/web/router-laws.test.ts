// Router laws (#148): arbitrary histories of page switches, saved views, opening/closing notes,
// in-place search/layout replacements, and browser Back/Forward pops must keep the history stack
// free of consecutive duplicates, never push on replace, and restore the exact route on every pop.
import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import type { Page } from "@/shared/pages";
import { type HistoryPort, Router } from "@/web/lib/router";

const PAGES = ["home", "notes", "shared", "trash", "settings"] as const;
const QUERIES = ["", "#task", "#work", "alpha"] as const;
const LAYOUTS = ["list", "grid", "board", "table"] as const;
const NOTES = ["n1", "n2", "n3"] as const;

type Op =
  | { type: "go"; page: Page }
  | { type: "showNotes"; q: string; layout: string }
  | { type: "openNote"; id: string }
  | { type: "closeNote" }
  | { type: "replaceQuery"; q: string }
  | { type: "replaceLayout"; layout: string }
  | { type: "back" }
  | { type: "forward" };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ type: fc.constant("go" as const), page: fc.constantFrom(...PAGES) }),
  fc.record({
    type: fc.constant("showNotes" as const),
    q: fc.constantFrom(...QUERIES),
    layout: fc.constantFrom(...LAYOUTS),
  }),
  fc.record({ type: fc.constant("openNote" as const), id: fc.constantFrom(...NOTES) }),
  fc.constant({ type: "closeNote" as const }),
  fc.record({ type: fc.constant("replaceQuery" as const), q: fc.constantFrom(...QUERIES) }),
  fc.record({ type: fc.constant("replaceLayout" as const), layout: fc.constantFrom(...LAYOUTS) }),
  fc.constant({ type: "back" as const }),
  fc.constant({ type: "forward" as const }),
);

/** Minimal in-memory browser session history stack implementing `HistoryPort`. */
class FakeHistory implements HistoryPort {
  stack: string[];
  index = 0;
  pushes = 0;
  replaces = 0;

  constructor(initial: string) {
    this.stack = [initial];
  }

  href = () => this.stack[this.index]!;

  push = (next: string) => {
    this.stack = [...this.stack.slice(0, this.index + 1), next];
    this.index = this.stack.length - 1;
    this.pushes++;
  };

  replace = (next: string) => {
    this.stack[this.index] = next;
    this.replaces++;
  };

  canBack = () => this.index > 0;
  canForward = () => this.index < this.stack.length - 1;

  back = () => {
    if (!this.canBack()) return false;
    this.index--;
    return true;
  };

  forward = () => {
    if (!this.canForward()) return false;
    this.index++;
    return true;
  };
}

/** Independent route parser for the law's oracle (does not import `src/web/lib/routes.ts`). */
function parseHref(href: string) {
  const url = new URL(href, "https://pad.test");
  const page: Page =
    url.pathname === "/notes"
      ? "notes"
      : url.pathname === "/shared"
        ? "shared"
        : url.pathname === "/trash"
          ? "trash"
          : url.pathname === "/settings"
            ? "settings"
            : "home";
  if (page !== "notes" && page !== "home")
    return { page, q: "", layout: null, note: null, view: null };
  const q = url.searchParams.get("q") ?? "";
  const layout = url.searchParams.get("layout") || null;
  const note = url.searchParams.get("note") || null;
  const view = url.searchParams.get("view") || null;
  if (page === "home" && !q && !layout && !note && !view)
    return { page: "home" as const, q: "", layout: null, note: null, view: null };
  return { page: "notes" as const, q, layout, note, view };
}

law(
  "router: history entries never duplicate on push, replace never pushes, and Back/Forward round-trips",
  {
    statement:
      "Every push navigation to a new URL appends one history entry (truncating forward entries); navigating to the current URL never pushes a duplicate; in-place query/layout replacements never change stack length and are ignored off /notes; every popstate restores the exact route of location without emitting push or replace, and walking Back to the start and Forward to the end visits every entry cleanly.",
    authority: "#148; src/web/lib/router.ts",
    limits:
      "Single tab, pure Router state machine against FakeHistory (browser DOM/React wiring is in test/e2e/navigation.test.ts).",
    inputs: fc.record({
      initial: fc.constantFrom(
        "/",
        "/notes",
        "/notes?layout=list",
        "/notes?q=%23task&layout=board",
        "/?note=n1",
        "/settings",
      ),
      ops: fc.array(opArb, { maxLength: 35 }),
    }),
    states: [
      "deduped",
      "replaced-in-place",
      "truncated-forward",
      "popped-back",
      "popped-forward",
      "off-notes-replace-ignored",
      "legacy-initial",
    ],
    constructed: [
      {
        name: "duplicate clicks never push extra entries",
        enters: ["deduped"],
        input: {
          initial: "/",
          ops: [
            { type: "go", page: "home" },
            { type: "go", page: "settings" },
            { type: "go", page: "settings" },
            { type: "showNotes", q: "#task", layout: "board" },
            { type: "showNotes", q: "#task", layout: "board" },
          ],
        },
      },
      {
        name: "in-place search and layout updates replace without pushing, and off-notes replaces are ignored",
        enters: ["replaced-in-place", "off-notes-replace-ignored"],
        input: {
          initial: "/notes?layout=list",
          ops: [
            { type: "replaceQuery", q: "alpha" },
            { type: "replaceLayout", layout: "grid" },
            { type: "go", page: "settings" },
            { type: "replaceQuery", q: "#work" },
          ],
        },
      },
      {
        name: "navigating after Back truncates forward history and Back/Forward round-trips",
        enters: ["popped-back", "popped-forward", "truncated-forward"],
        input: {
          initial: "/",
          ops: [
            { type: "showNotes", q: "#task", layout: "board" },
            { type: "openNote", id: "n1" },
            { type: "openNote", id: "n2" },
            { type: "back" },
            { type: "forward" },
            { type: "back" },
            { type: "go", page: "trash" },
          ],
        },
      },
      {
        name: "legacy /?note= initial URL routes to notes and navigates cleanly",
        enters: ["legacy-initial"],
        input: {
          initial: "/?note=n1",
          ops: [{ type: "closeNote" }, { type: "back" }],
        },
      },
    ],
    seeds: [42, 148, 2026],
    check: ({ initial, ops }, reach) => {
      if (initial.startsWith("/?")) reach("legacy-initial");
      const fake = new FakeHistory(initial);
      const router = new Router(fake);
      const fallback = "list";

      expect(router.currentRoute()).toEqual(parseHref(fake.href()));

      for (const op of ops) {
        const beforeStackLen = fake.stack.length;
        const beforeIndex = fake.index;
        const beforePushes = fake.pushes;
        const beforeReplaces = fake.replaces;
        const beforePopSeq = router.get().popSeq;
        const wasNotes = router.currentRoute().page === "notes";

        switch (op.type) {
          case "go":
            router.go(op.page, fallback);
            break;
          case "showNotes":
            router.showNotes(op.q, op.layout);
            break;
          case "openNote":
            router.openNote(op.id, fallback);
            break;
          case "closeNote":
            router.closeNote(fallback);
            break;
          case "replaceQuery":
            router.replaceNotes({ q: op.q });
            break;
          case "replaceLayout":
            router.replaceNotes({ layout: op.layout });
            break;
          case "back":
            if (fake.back()) {
              router.pop();
              reach("popped-back");
              expect(router.get().popSeq).toBe(beforePopSeq + 1);
              expect(fake.pushes).toBe(beforePushes);
              expect(fake.replaces).toBe(beforeReplaces);
            }
            break;
          case "forward":
            if (fake.forward()) {
              router.pop();
              reach("popped-forward");
              expect(router.get().popSeq).toBe(beforePopSeq + 1);
              expect(fake.pushes).toBe(beforePushes);
              expect(fake.replaces).toBe(beforeReplaces);
            }
            break;
        }

        // Every route matches location after every operation.
        expect(router.currentRoute()).toEqual(parseHref(fake.href()));

        if (op.type === "replaceQuery" || op.type === "replaceLayout") {
          // In-place updates NEVER push.
          expect(fake.pushes).toBe(beforePushes);
          expect(fake.stack.length).toBe(beforeStackLen);
          if (wasNotes && fake.replaces > beforeReplaces) reach("replaced-in-place");
          if (!wasNotes) {
            expect(fake.replaces).toBe(beforeReplaces);
            reach("off-notes-replace-ignored");
          }
        } else if (op.type !== "back" && op.type !== "forward") {
          // Push operations never call replaceState, and either push once or dedupe (0 pushes).
          expect(fake.replaces).toBe(beforeReplaces);
          expect(fake.pushes - beforePushes).toBeLessThanOrEqual(1);
          if (fake.pushes === beforePushes) reach("deduped");
          if (fake.pushes > beforePushes && beforeIndex < beforeStackLen - 1)
            reach("truncated-forward");
          // Pushing never creates two identical consecutive history entries.
          if (fake.pushes > beforePushes) {
            expect(fake.stack[fake.index]).not.toBe(fake.stack[fake.index - 1]);
          }
        }
      }

      // Full Back -> Forward round-trip across the entire remaining history stack.
      const snapshot = [...fake.stack];
      const pushesBefore = fake.pushes;
      const replacesBefore = fake.replaces;
      while (fake.back()) {
        const popped = router.pop();
        expect(popped).toEqual(parseHref(snapshot[fake.index]!));
        expect(router.currentRoute()).toEqual(popped);
      }
      expect(fake.index).toBe(0);
      while (fake.forward()) {
        const popped = router.pop();
        expect(popped).toEqual(parseHref(snapshot[fake.index]!));
        expect(router.currentRoute()).toEqual(popped);
      }
      expect(fake.index).toBe(snapshot.length - 1);
      expect(fake.pushes).toBe(pushesBefore);
      expect(fake.replaces).toBe(replacesBefore);
    },
  },
);

describe("Router helpers", () => {
  test("replaceRoute updates href in place without pushing and updates notesRoute", () => {
    const fake = new FakeHistory("/?text=shared");
    const router = new Router(fake);
    router.replaceRoute({ page: "notes", q: "", layout: "list", note: null, view: null });
    expect(fake.pushes).toBe(0);
    expect(fake.replaces).toBe(1);
    expect(fake.href()).toBe("/notes?layout=list");
    expect(router.notesRoute()).toEqual({
      page: "notes",
      q: "",
      layout: "list",
      note: null,
      view: null,
    });
  });

  test("finishOpening only clears the matching note id", () => {
    const fake = new FakeHistory("/notes?layout=list");
    const router = new Router(fake);
    router.openNote("n1", "list");
    expect(router.get().opening).toBe("n1");
    router.openNote("n2", "list");
    expect(router.get().opening).toBe("n2");
    router.finishOpening("n1");
    expect(router.get().opening).toBe("n2");
    router.finishOpening("n2");
    expect(router.get().opening).toBeNull();
    router.setOpening("n3");
    expect(router.get().opening).toBe("n3");
    router.setOpening(null);
    expect(router.get().opening).toBeNull();
  });
});
