// Router laws: arbitrary histories of page switches, saved views, opening/closing notes,
// in-place search/layout replacements, and browser Back/Forward pops must keep the history stack
// free of consecutive duplicates, never push on replace, and restore the exact route on every pop.
import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { type HistoryPort, Router } from "@/app/ui/helpers/router";
import type { Page } from "@/shared/domain/pages";

const PAGES = ["home", "notes", "agents", "shared", "trash", "settings"] as const;
const QUERIES = ["", "#task", "#work", "alpha"] as const;
const LAYOUTS = ["list", "grid", "board", "table"] as const;
const NOTES = ["n1", "n2", "n3"] as const;
const VIEWS = [null, "Tasks"] as const;
const SPACES = [null, "s1", "none"] as const;

type Op =
  | { type: "go"; page: Page }
  | { type: "showNotes"; q: string; view: string | null; layout: string; space: string | null }
  | { type: "openNote"; id: string }
  | { type: "closeNote" }
  | { type: "replaceQuery"; q: string }
  | { type: "replaceLayout"; layout: string }
  | { type: "replaceSpace"; space: string | null }
  | { type: "back" }
  | { type: "forward" };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ type: fc.constant("go" as const), page: fc.constantFrom(...PAGES) }),
  fc.record({
    type: fc.constant("showNotes" as const),
    q: fc.constantFrom(...QUERIES),
    view: fc.constantFrom(...VIEWS),
    layout: fc.constantFrom(...LAYOUTS),
    space: fc.constantFrom(...SPACES),
  }),
  fc.record({ type: fc.constant("openNote" as const), id: fc.constantFrom(...NOTES) }),
  fc.constant({ type: "closeNote" as const }),
  fc.record({ type: fc.constant("replaceQuery" as const), q: fc.constantFrom(...QUERIES) }),
  fc.record({ type: fc.constant("replaceLayout" as const), layout: fc.constantFrom(...LAYOUTS) }),
  fc.record({ type: fc.constant("replaceSpace" as const), space: fc.constantFrom(...SPACES) }),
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

/** Independent route parser for the law's oracle (does not import `src/app/ui/helpers/routes.ts`). */
function parseHref(href: string) {
  const url = new URL(href, "https://pad.test");
  // An open note is the path (`/notes/<id>`); the query form is what older links wrote.
  const pathNote = /^\/notes\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  const page: Page =
    url.pathname === "/notes" || pathNote
      ? "notes"
      : url.pathname === "/agents"
        ? "agents"
        : url.pathname === "/shared"
          ? "shared"
          : url.pathname === "/trash"
            ? "trash"
            : url.pathname === "/settings"
              ? "settings"
              : "home";
  if (page !== "notes" && page !== "home")
    return {
      page,
      q: "",
      layout: null,
      note: null,
      view: null,
      space: null,
      sort: null,
      doc: null,
    };
  const q = url.searchParams.get("q") ?? "";
  const layout = url.searchParams.get("layout") || null;
  const note = pathNote ? decodeURIComponent(pathNote) : url.searchParams.get("note") || null;
  const view = url.searchParams.get("view") || null;
  const space = url.searchParams.get("space") || null;
  const sort = url.searchParams.get("sort") || null;
  if (page === "home" && !q && !layout && !note && !view && !space && !sort)
    return {
      page: "home" as const,
      q: "",
      layout: null,
      note: null,
      view: null,
      space: null,
      sort: null,
      doc: null,
    };
  return { page: "notes" as const, q, layout, note, view, space, sort, doc: null };
}

law(
  "router: history entries never duplicate on push, replace never pushes, and Back/Forward round-trips",
  {
    statement:
      "Every push navigation to a new URL appends one history entry (truncating forward entries); navigating to the current URL never pushes a duplicate; in-place query/layout/Space replacements never change stack length and are ignored off /notes; opening and closing a note keeps the search, view and Space it was opened from; a view is pending only when an address named it (opened at, or popped to), never because an in-app navigation did; every popstate restores the exact route of location without emitting push or replace, and walking Back to the start and Forward to the end visits every entry cleanly.",
    authority: "src/app/ui/helpers/router.ts",
    limits:
      "Single tab, pure Router state machine against FakeHistory (browser DOM/React wiring is in test/e2e/navigation.test.ts).",
    inputs: fc.record({
      initial: fc.constantFrom(
        "/",
        "/notes",
        "/notes?layout=list",
        "/notes?q=%23task&layout=board",
        "/notes?view=Tasks&layout=sections&space=s1",
        "/?note=n1",
        "/notes?note=n1&layout=board",
        "/notes/n1",
        "/notes/n1?q=%23task&layout=board",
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
      "note-address-initial",
      "view-kept-by-note",
      "view-popped-to",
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
            { type: "showNotes", q: "", view: "Tasks", layout: "board", space: null },
            { type: "showNotes", q: "", view: "Tasks", layout: "board", space: null },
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
            { type: "showNotes", q: "", view: "Tasks", layout: "board", space: null },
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
        name: "a note opened from a view in a Space keeps both, and Back to the view has it applied again",
        enters: ["view-kept-by-note", "view-popped-to"],
        input: {
          initial: "/",
          ops: [
            { type: "showNotes", q: "", view: "Tasks", layout: "board", space: "s1" },
            { type: "openNote", id: "n1" },
            { type: "closeNote" },
            { type: "back" },
          ],
        },
      },
      {
        name: "a note's own address opens the note, and closing it returns to the list it came from",
        enters: ["note-address-initial"],
        input: {
          initial: "/notes/n1?q=%23task&layout=board",
          ops: [{ type: "closeNote" }, { type: "back" }],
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
      if (initial.startsWith("/?") || initial.includes("note=")) reach("legacy-initial");
      if (initial.startsWith("/notes/")) reach("note-address-initial");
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
        const beforePending = router.get().pendingView;
        const wasNotes = router.currentRoute().page === "notes";

        switch (op.type) {
          case "go":
            router.go(op.page, fallback);
            break;
          case "showNotes":
            router.showNotes({
              q: op.q,
              view: op.view,
              layout: op.layout,
              space: op.space,
              sort: null,
            });
            expect(router.get().pendingView).toBeNull();
            break;
          case "openNote":
          case "closeNote": {
            const { q, view, space } = router.notesRoute();
            if (op.type === "openNote") router.openNote(op.id, fallback);
            else router.closeNote(fallback);
            expect(router.currentRoute()).toMatchObject({ q, view, space });
            if (view) reach("view-kept-by-note");
            break;
          }
          case "replaceQuery":
            router.replaceNotes({ q: op.q });
            break;
          case "replaceLayout":
            router.replaceNotes({ layout: op.layout });
            break;
          case "replaceSpace":
            router.replaceNotes({ space: op.space });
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

        const popped = router.get().popSeq > beforePopSeq;
        if (popped) expect(router.get().pendingView).toBe(router.currentRoute().view);
        else if (beforePending === null) expect(router.get().pendingView).toBeNull();
        if (popped && router.get().pendingView) reach("view-popped-to");
        router.settleView();
        expect(router.get().pendingView).toBeNull();

        if (op.type.startsWith("replace")) {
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
    const route = {
      page: "notes" as const,
      q: "",
      layout: "list",
      note: null,
      view: null,
      space: null,
      sort: null,
      doc: null,
    };
    router.replaceRoute(route);
    expect(fake.pushes).toBe(0);
    expect(fake.replaces).toBe(1);
    expect(fake.href()).toBe("/notes?layout=list");
    expect(router.notesRoute()).toEqual(route);
  });

  test("going somewhere is a move, and an address that follows the screen isn't", () => {
    const fake = new FakeHistory("/notes?layout=list");
    const router = new Router(fake);
    router.replaceNotes({ q: "#task" });
    router.replaceNotes({ note: "n1" });
    expect(router.moves()).toBe(0);
    router.openNote("n2", "list");
    router.closeNote("list");
    router.openDoc(null);
    fake.back();
    router.pop();
    expect(router.moves()).toBe(4);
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
