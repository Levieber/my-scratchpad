import { describe, expect, test } from "bun:test";

import { nextPendingRename, type PendingRename } from "@/modules/notes/ui/helpers/rename-links";

describe("nextPendingRename", () => {
  test("starts tracking the old title when a saved note's title changes", () => {
    expect(
      nextPendingRename(null, { noteId: "a", oldTitle: "Old title", newTitle: "New title" }),
    ).toEqual({ noteId: "a", from: "Old title" });
  });

  test("ignores a save whose title did not change (case-insensitive)", () => {
    expect(
      nextPendingRename(null, { noteId: "a", oldTitle: "Old title", newTitle: " old TITLE " }),
    ).toBeNull();
  });

  test("keeps the original old title across follow-up autosaves while typing the new title", () => {
    const first: PendingRename = { noteId: "a", from: "Old title" };
    expect(
      nextPendingRename(first, { noteId: "a", oldTitle: "New", newTitle: "New title" }),
    ).toEqual({ noteId: "a", from: "Old title" });
  });

  test("clears the prompt if the user changes the title back to the original title", () => {
    const first: PendingRename = { noteId: "a", from: "Old title" };
    expect(
      nextPendingRename(first, { noteId: "a", oldTitle: "New", newTitle: "old title" }),
    ).toBeNull();
  });

  test("replaces the prompt if a different note is renamed", () => {
    const first: PendingRename = { noteId: "a", from: "Old A" };
    expect(nextPendingRename(first, { noteId: "b", oldTitle: "Old B", newTitle: "New B" })).toEqual(
      { noteId: "b", from: "Old B" },
    );
  });
});
