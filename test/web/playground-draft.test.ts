import { describe, expect, test } from "bun:test";

import { docsPages } from "@/server/manual/pages";
import { COMPONENT_DOCS } from "@/shared/components";
import { PLAYGROUND } from "@/shared/pages";
import { draftOf, inputOf, untitledLine } from "@/web/lib/playground-draft";

describe("the playground's draft", () => {
  test("a documented example keeps its sample notes through the lines they are edited as", () => {
    for (const { examples } of COMPONENT_DOCS)
      for (const example of examples) {
        const { notes, body } = inputOf(draftOf(example));
        expect(body).toBe(example.block);
        expect(notes).toEqual(
          (example.sample_data ?? []).map((n) => ({ ...n, tags: [...n.tags] })),
        );
      }
  });

  test("blank lines are no notes, and a line of tags alone is told by its place", () => {
    const draft = { samples: "Tea #a\n\n  \nBus", body: "", query: " ", today: "" };
    expect(inputOf(draft)).toEqual({
      body: "",
      notes: [
        { title: "Tea", tags: ["a"] },
        { title: "Bus", tags: [] },
      ],
    });
    expect(untitledLine(draft.samples)).toBe(0);
    expect(untitledLine("Tea\n\n#a #b")).toBe(3);
  });

  test("no documentation page takes its address", () => {
    expect(docsPages("en").map((page) => page.name)).not.toContain(PLAYGROUND);
  });
});
