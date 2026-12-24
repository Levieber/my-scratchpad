import { describe, expect, test } from "bun:test";

import { revisionContent } from "@/modules/notes/domain/revisions";
import type { FullRevision } from "@/shared/domain/domain";

describe("revisionContent", () => {
  test("extracts only the restorable content fields and copies tags", () => {
    const rev: FullRevision = {
      id: 7,
      note_id: "n1",
      title: "Earlier title",
      body: "Earlier body",
      tags: ["alpha", "beta"],
      author: "claude-code",
      client: null,
      caller: null,
      model: null,
      updated_at: "2026-01-02T03:04:05.000Z",
      added: 2,
      removed: 1,
    };
    const patch = revisionContent(rev);
    expect(patch).toEqual({
      title: "Earlier title",
      body: "Earlier body",
      tags: ["alpha", "beta"],
    });
    expect(patch.tags).not.toBe(rev.tags);
  });
});
