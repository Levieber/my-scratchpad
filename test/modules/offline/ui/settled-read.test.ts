// What was added to a list while it waited stays there once it is sent, until the list is read again.
import { expect, test } from "bun:test";

import { fields, serverNote } from "@test/modules/offline/ui/fake-server";

import type { NamedId } from "@/modules/offline/ui/helpers/linking";
import { Outbox } from "@/modules/offline/ui/helpers/outbox";
import { type Here, settledRead } from "@/modules/offline/ui/helpers/settled-read";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import type { Note } from "@/shared/domain/domain";

const shelf = serverNote({ id: "shelf", title: "Shelf" });

const here = (named?: NamedId): Here => {
  const read = (id: string) => (id === shelf.id ? shelf : undefined);
  return {
    search: (q, space, { sort, limit, records }) => ({
      q,
      space,
      sort,
      limit,
      records,
      today: "2026-12-20",
      read,
    }),
    read,
    named: () => named,
  };
};

const landed = (patch: Partial<Note>): Outcome => {
  const note = serverNote({ id: "jam", title: "Jam", ...patch });
  const outbox = new Outbox(null);
  outbox.save(
    "jam",
    fields({ title: note.title, body: note.body, parent_id: note.parent_id }),
    null,
  );
  return { sent: outbox.all()[0]!, note, merged: false, conflict: false };
};

const after = (outcome: Outcome, kind: string, asked: string, list: Note[] = [], named?: NamedId) =>
  settledRead(list, ["server", "notes", kind, asked, null], outcome, here(named)).map((n) => n.id);

test("a picker keeps the note it offers", () => {
  expect(after(landed({}), "link-choices", "ja")).toEqual(["jam"]);
  expect(after(landed({}), "link-search", "ja")).toEqual(["jam"]);
  expect(after(landed({}), "link-choices", "bread")).toEqual([]);
});

test("a page that what was sent made is still offered", () => {
  expect(after(landed({ parent_id: "shelf" }), "pages", "she")).toEqual(["shelf"]);
});

test("a note says it is linked from what was sent, and not from one whose link went", () => {
  const byId = landed({ body: "[[shelf]]" });
  expect(after(byId, "backlinks", "shelf")).toEqual(["jam"]);
  const byTitle = landed({ body: "See [[Shelf]]" });
  const isIt = { id: "shelf", settled: true };
  expect(after(byTitle, "backlinks", "shelf", [], isIt)).toEqual(["jam"]);
  expect(after(byTitle, "backlinks", "shelf", [], { id: "another", settled: true })).toEqual([]);
  expect(
    after(landed({ body: "none" }), "backlinks", "shelf", [serverNote({ id: "jam" })]),
  ).toEqual([]);
});
