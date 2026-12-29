import { describe, expect, test } from "bun:test";

import { hiddenFirst } from "@/modules/sharing/domain/text-hidden";
import { broughtIn, shareSet, textHiddenOf } from "@/modules/sharing/ui/helpers/share-set";
import { leavesOut, linkPaths } from "@/modules/sharing/ui/helpers/shared-note";
import type { Share, SharedNote, SharePreview } from "@/shared/domain/domain";

const preview = (over: Partial<SharePreview>): SharePreview => ({
  share: null,
  embedded: [],
  linked: [],
  text_hidden: [],
  ...over,
});

describe("what sharing a note brings along", () => {
  test("counts each note not shared yet once, and asks only for what brings something", () => {
    const set = shareSet(
      preview({
        linked: [
          { id: "a", title: "A", shared: false },
          { id: "b", title: "B", shared: true },
        ],
        embedded: [
          { id: "a", title: "A", shared: false },
          { id: "c", title: "C", shared: false },
        ],
      }),
    );
    expect(set).toEqual({
      count: 2,
      flags: { embeds: true, links: true },
    });
  });

  test("asks only for the links when nothing is embedded", () => {
    expect(shareSet(preview({ linked: [{ id: "a", title: "A", shared: false }] }))).toMatchObject({
      count: 1,
      flags: { embeds: false, links: true },
    });
    expect(shareSet(undefined).count).toBe(0);
  });
});

describe("what a visitor gets no text of", () => {
  test("tells the note itself from the others, and names only the first of many", () => {
    const named = (id: string) => ({ id, title: id.toUpperCase(), shared: false });
    const of = (...ids: string[]) =>
      textHiddenOf("a", preview({ text_hidden: ids.map(named) }), true);
    expect(of()).toMatchObject({ any: false, own: false, named: "" });
    expect(of("a")).toMatchObject({ any: true, own: true, others: [] });
    expect(of("b")).toMatchObject({ any: true, own: false, named: "B" });
    expect(of("a", "b", "c", "d", "e")).toMatchObject({ own: true, named: "B, C, D…" });
  });

  test("says nothing for a server that doesn't tell", () => {
    const { text_hidden: _, ...older } = preview({});
    expect(textHiddenOf("a", older as SharePreview, true).any).toBe(false);
  });

  test("leaves out a note that has no link and gets none", () => {
    const linked = [
      { id: "b", title: "B", shared: false },
      { id: "c", title: "C", shared: true },
    ];
    const both = preview({ text_hidden: linked });
    expect(textHiddenOf("a", both, true).named).toBe("B, C");
    expect(textHiddenOf("a", both, false).named).toBe("C");
    const onlyB = preview({ text_hidden: linked.slice(0, 1) });
    expect(textHiddenOf("a", onlyB, false).any).toBe(false);
  });
});

describe("a shared note's page", () => {
  const note = (over: Partial<SharedNote>): SharedNote => ({
    title: "T",
    body: "",
    updated_at: "2026-01-01T00:00:00Z",
    embeds: [],
    stats: [],
    files: [],
    links: [],
    ...over,
  });

  test("leaves something out when a link leads nowhere or a view shows nothing", () => {
    const linked = note({
      body: "See [[A]] and `[[code]]`.",
      links: [{ target: "A", path: "/s/x" }],
    });
    expect(linkPaths(linked).get("A")).toBe("/s/x");
    expect(leavesOut(linked)).toBe(false);
    expect(leavesOut(note({ body: "See [[A]] and [[B|b]]." }))).toBe(true);
    const view = { ref: 0, layout: null, options: {} };
    expect(leavesOut(note({ embeds: [{ ...view, notes: [] }] }))).toBe(true);
    // A view showing some notes says nothing of how many others there were.
    const shown = {
      path: "/s/x",
      title: "A",
      body: "",
      tags: [],
      kind: "note" as const,
      progress: { done: 0, total: 0 },
      updated_at: "2026-12-01T00:00:00.000Z",
    };
    expect(leavesOut(note({ embeds: [{ ...view, notes: [shown] }] }))).toBe(false);
  });
});

test("counts all that ends with a link: what it brought in, and what those did", () => {
  const share = (note_id: string, via: string | null) => ({ note_id, via }) as Share;
  const shares = [share("a", null), share("b", "a"), share("c", "b"), share("d", null)];
  expect(["a", "b", "c", "d", "e"].map((id) => broughtIn(shares, id))).toEqual([2, 1, 0, 0, 0]);
});

test("where one note fits, it names the one shared, or else one that it shows", () => {
  const named = (id: string) => ({ id });
  expect(hiddenFirst("a", [named("b"), named("a")])).toEqual(named("a"));
  expect(hiddenFirst("a", [named("b")])).toEqual(named("b"));
  expect([hiddenFirst("a", []), hiddenFirst("a")]).toEqual([undefined, undefined]);
});
