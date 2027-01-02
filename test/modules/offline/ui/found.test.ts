// What a search shows of the notes this device hasn't sent: only what it can tell that it finds.
import { describe, expect, test } from "bun:test";

import { fields, serverNote } from "@test/modules/offline/ui/fake-server";

import { settledSearch, withFound, withPagesMade } from "@/modules/offline/ui/helpers/found";
import { baseOf, Outbox } from "@/modules/offline/ui/helpers/outbox";
import type { Note } from "@/shared/domain/domain";

const reading = (q: string, known: readonly Note[] = [], space: string | null = null) => ({
  q,
  space,
  today: "2026-12-20",
  read: (id: string) => known.find((n) => n.id === id),
});
const ids = (notes: readonly Note[]) => notes.map((n) => n.id);

describe("the notes a search finds once the outbox is sent", () => {
  test("a note made here is on top of those the server answered, the latest first", () => {
    const outbox = new Outbox(null);
    outbox.save("first", fields({ body: "jam one" }), null);
    outbox.save("other", fields({ body: "bread" }), null);
    outbox.save("second", fields({ body: "jam two" }), null);
    const listed = [serverNote({ id: "old", body: "jam" })];
    expect(ids(withFound(listed, outbox.all(), reading("jam")))).toEqual([
      "second",
      "first",
      "old",
    ]);
  });

  test("an edit keeps who wrote the note, so a search by author isn't told otherwise", () => {
    const known = serverNote({ id: "theirs", author: "claude-code", body: "plain" });
    const outbox = new Outbox(null);
    outbox.save("theirs", fields({ title: known.title, body: "jam" }), baseOf(known));
    expect(ids(withFound([], outbox.all(), reading("jam author:agent", [known])))).toEqual([
      "theirs",
    ]);
    expect(withFound([], outbox.all(), reading("jam author:human", [known]))).toEqual([]);
    // Not read here, who wrote it isn't known: only a search that doesn't ask finds it.
    expect(withFound([], outbox.all(), reading("jam author:human"))).toEqual([]);
    expect(ids(withFound([], outbox.all(), reading("jam")))).toEqual(["theirs"]);
  });

  test("under a page this device hasn't read, a search by Space leaves the note out", () => {
    const space = serverNote({ id: "a-space", tags: ["kind:space"] });
    const page = serverNote({ id: "a-page", parent_id: space.id });
    const outbox = new Outbox(null);
    outbox.save("note", fields({ body: "jam", parent_id: page.id }), null);
    const found = (known: readonly Note[]) =>
      withFound([], outbox.all(), reading("jam", known, space.id));
    expect(found([page, space]).map((n) => [n.id, n.space_id])).toEqual([["note", space.id]]);
    expect(found([page])).toEqual([]);
  });

  test("a note under a page deleted here reads as at the top", () => {
    const page = serverNote({ id: "a-page" });
    const outbox = new Outbox(null);
    outbox.save("note", fields({ body: "jam", parent_id: page.id }), null);
    outbox.delete(page.id, baseOf(page));
    expect(withFound([], outbox.all(), reading("in:a-page", [page]))).toEqual([]);
  });

  test("a page is offered for `in:` once something here is put under it, and not once it is deleted", () => {
    const page = serverNote({ id: "a-page", title: "Shelf" });
    const outbox = new Outbox(null);
    outbox.save("note", fields({ body: "jam", parent_id: page.id }), null);
    const offered = () => withPagesMade([], outbox.all(), reading("she", [page]));
    expect(offered().map((n) => [n.id, n.subpages])).toEqual([["a-page", 1]]);
    outbox.delete(page.id, baseOf(page));
    expect(offered()).toEqual([]);
  });

  test("what landed stays in the searches that find it, and comes into no other", () => {
    const outbox = new Outbox(null);
    outbox.save("note", fields({ body: "jam" }), null);
    const [sent] = outbox.all();
    const note = serverNote({ id: "note", body: "jam" });
    const landed = { sent: sent!, note, merged: false, conflict: false };
    expect(ids(settledSearch([], landed, reading("jam")))).toEqual(["note"]);
    expect(settledSearch([], landed, reading("bread"))).toEqual([]);
  });
});
