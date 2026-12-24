import { describe, expect, test } from "bun:test";

import {
  isSpaceNote,
  latestActivity,
  sortSpaces,
  SPACE_TAG,
  spaceChecklist,
  spaceDescription,
  summarizeSpace,
} from "@/modules/notes/domain/spaces";

describe("notes/spaces", () => {
  test("recognises kind:space notes regardless of tag case", () => {
    expect(SPACE_TAG).toBe("kind:space");
    expect(isSpaceNote({ tags: ["kind:space", "blog"] })).toBe(true);
    expect(isSpaceNote({ tags: ["Kind:Space"] })).toBe(true);
    // A bare `#space` is an ordinary tag.
    expect(isSpaceNote({ tags: ["space"] })).toBe(false);
    expect(isSpaceNote({ tags: ["kind:records"] })).toBe(false);
    expect(isSpaceNote({ tags: ["workspace", "blog"] })).toBe(false);
    expect(isSpaceNote({ tags: [] })).toBe(false);
  });

  test("spaceDescription drops heading marks that other markdown wrapped", () => {
    for (const line of ["- [x] # Plan", "> ## Plan", "**# Plan**", "[# Plan](https://example.com)"])
      expect({ line, description: spaceDescription(line) }).toEqual({ line, description: "Plan" });
  });

  test("spaceDescription picks the first non-heading preview line", () => {
    expect(
      spaceDescription("# Blog\n\nDrafts, outlines & published posts\n\n## Drafts", "Blog"),
    ).toBe("Drafts, outlines & published posts");
    expect(spaceDescription("# Only heading\n## Another heading", "Only heading")).toBe("");
    expect(spaceDescription("Blog\nDrafts & ideas", "Blog")).toBe("Drafts & ideas");
    expect(spaceDescription("```pad-view\nquery: #blog\n```\nReal description", "Blog")).toBe(
      "Real description",
    );
    expect(
      spaceDescription(
        "# Launch\n\n```ts\nconst notDescription = true;\n```\n\n> Beta rollout and **press kit**",
        "Launch",
      ),
    ).toBe("Beta rollout and press kit");
    expect(spaceDescription("# Tasks\n- [ ] Ship beta\n- [x] Write docs", "Tasks")).toBe(
      "Ship beta",
    );
    expect(spaceDescription("# Empty\n---\n\nFirst paragraph", "Empty")).toBe("First paragraph");
    expect(
      spaceDescription("# Launch\nTrack [[Press kit]] and [[Beta feedback|feedback]]", "Launch"),
    ).toBe("Track Press kit and feedback");
    expect(spaceDescription("", "Empty")).toBe("");
  });

  test("spaceDescription truncates overly long lines cleanly", () => {
    const long = "word ".repeat(60).trim();
    const out = spaceDescription(long, "Title", 40);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out.endsWith("…")).toBe(true);
  });

  test("spaceChecklist returns { done, total } only when the space note itself has tasks", () => {
    expect(spaceChecklist("# Blog\nNo checkboxes here")).toBeNull();
    expect(spaceChecklist("- [ ]\nEmpty placeholder only")).toBeNull();
    expect(spaceChecklist("```md\n- [ ] In a fence\n```")).toBeNull();
    expect(spaceChecklist("# Launch\n- [x] Beta\n- [ ] Press kit\n- [X] Docs")).toEqual({
      done: 2,
      total: 3,
    });
  });

  test("latestActivity picks the latest timestamp across the space and its descendants", () => {
    expect(latestActivity("2026-10-01T10:00:00.000Z", null)).toBe("2026-10-01T10:00:00.000Z");
    expect(latestActivity("2026-10-01T10:00:00.000Z", "2026-10-01T09:00:00.000Z")).toBe(
      "2026-10-01T10:00:00.000Z",
    );
    expect(latestActivity("2026-10-01T10:00:00.000Z", "2026-10-01T12:00:00.000Z")).toBe(
      "2026-10-01T12:00:00.000Z",
    );
  });

  test("summarizeSpace builds the API shape and sortSpaces orders pinned first, then activity", () => {
    const blog = summarizeSpace({
      id: "blog-1",
      title: "Blog",
      body: "# Blog\n\nDrafts and outlines",
      tags: ["kind:space", "writing"],
      updated_at: "2026-10-01T10:00:00.000Z",
      pinned: false,
      note_count: 4,
      max_descendant_updated_at: "2026-10-02T12:00:00.000Z",
    });
    expect(blog).toEqual({
      id: "blog-1",
      title: "Blog",
      description: "Drafts and outlines",
      pinned: false,
      tags: ["kind:space", "writing"],
      note_count: 4,
      last_activity_at: "2026-10-02T12:00:00.000Z",
      checklist: null,
    });

    const launch = summarizeSpace({
      id: "launch-1",
      title: "Launch",
      body: "# Launch\nBeta plan\n- [x] Alpha\n- [ ] Beta",
      tags: ["kind:space"],
      updated_at: "2026-10-01T08:00:00.000Z",
      pinned: true,
      note_count: 2,
      max_descendant_updated_at: null,
    });
    expect(launch.checklist).toEqual({ done: 1, total: 2 });

    const finances = summarizeSpace({
      id: "fin-1",
      title: "Finances",
      body: "# Finances\nBudget",
      tags: ["kind:space"],
      updated_at: "2026-10-03T08:00:00.000Z",
      pinned: true,
      note_count: 0,
      max_descendant_updated_at: null,
    });

    const input = [blog, launch, finances];
    const sorted = sortSpaces(input);
    expect(sorted.map((s) => s.id)).toEqual(["fin-1", "launch-1", "blog-1"]);
    // Does not mutate input.
    expect(input.map((s) => s.id)).toEqual(["blog-1", "launch-1", "fin-1"]);
  });
});
