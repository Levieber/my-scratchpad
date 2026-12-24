import { describe, expect, test } from "bun:test";

import { COMPONENT_DOCS } from "@/modules/blocks/domain/components";
import { docsPages } from "@/modules/docs/server/manual/pages";
import { draftOf, inputOf, isUntitled } from "@/modules/docs/ui/helpers/playground-draft";
import { PLAYGROUND } from "@/shared/domain/pages";

describe("the playground's draft", () => {
  test("a documented example keeps its sample notes through the inputs they are edited in", () => {
    for (const { examples } of COMPONENT_DOCS)
      for (const example of examples) {
        const { notes, body } = inputOf(draftOf(example));
        expect(body).toBe(example.block);
        expect(notes).toEqual(
          (example.sample_data ?? []).map((n) => ({ ...n, tags: [...n.tags] })),
        );
      }
  });

  test("a note not written yet is left out, and one with tags alone lacks its title", () => {
    const samples = [
      { id: 1, title: " Tea ", tags: "#a  b:1\n#" },
      { id: 2, title: "", tags: " " },
      { id: 3, title: "Bus", tags: "" },
      { id: 4, title: " ", tags: "#a" },
    ];
    expect(inputOf({ samples, body: "", query: " ", today: "" })).toEqual({
      body: "",
      notes: [
        { title: "Tea", tags: ["a", "b:1"] },
        { title: "Bus", tags: [] },
      ],
    });
    expect(samples.filter(isUntitled).map(({ id }) => id)).toEqual([4]);
  });

  test("no documentation page takes its address", () => {
    expect(docsPages("en").map((page) => page.name)).not.toContain(PLAYGROUND);
  });
});
