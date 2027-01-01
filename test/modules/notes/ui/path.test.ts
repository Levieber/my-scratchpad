// A page above the open note can be saved again and again while the breadcrumbs wait for it.
import { afterEach, expect, spyOn, test } from "bun:test";

import { fields, serverNote } from "@test/modules/offline/ui/fake-server";

// The cache is keyed by the browser's origin.
globalThis.location ??= { origin: "http://pad.test" } as Location;
const { api } = await import("@/app/ui/helpers/api");
const { queryClient, settle } = await import("@/app/ui/helpers/queries");
const { noteFor } = await import("@/modules/notes/ui/hooks/path.hook");

afterEach(() => queryClient.clear());

test("a page saved while its read is slow is known from that save, not asked for again", async () => {
  const note = serverNote({ id: "above", title: "As saved" });
  const get = spyOn(api, "get").mockImplementation(() => new Promise(() => {}));
  try {
    const read = noteFor("above");
    settle({
      sent: { op: "save", id: "above", seq: 1, fields: fields(), base: null },
      note,
      merged: false,
      conflict: false,
    });
    expect(await Promise.race([read, Bun.sleep(50)])).toEqual(note);
    expect(get).toHaveBeenCalledTimes(1);
  } finally {
    get.mockRestore();
  }
});
