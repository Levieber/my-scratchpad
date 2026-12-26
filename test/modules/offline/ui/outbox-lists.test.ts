// Tabs and accounts of one browser, each with an outbox of its own over the same storage.
import { describe, expect, test } from "bun:test";

import { fields, memoryStorage } from "@test/modules/offline/ui/fake-server";

import { Outbox, type Pending } from "@/modules/offline/ui/helpers/outbox";
import { adoptLeft, holdList, listKey } from "@/modules/offline/ui/helpers/outbox-lists";

/** Web Locks as far as the lists use them, with a way to close the tab that holds one. */
function fakeLocks() {
  const held = new Set<string>();
  const request = async (name: string, a: unknown, b?: unknown) => {
    const run = (b ?? a) as (lock: object | null) => unknown;
    if (held.has(name)) return run(null);
    held.add(name);
    const result = await run({});
    held.delete(name);
    return result;
  };
  return {
    locks: { request } as unknown as Pick<LockManager, "request">,
    close: (tab: string) => void held.delete(`pad-outbox:${tab}`),
  };
}

function browser() {
  const storage = memoryStorage();
  const { locks, close } = fakeLocks();
  const open = (account: string | undefined, tab: string) => {
    holdList(locks, tab);
    const outbox = new Outbox(storage, listKey(account, tab));
    const adopt = (
      busy: string | null = null,
      taken: (edits: readonly Pending[]) => void = () => {},
    ) => adoptLeft(outbox, storage, locks, { account, tab, busy: ({ id }) => id === busy, taken });
    return { outbox, adopt };
  };
  return { storage, open, close };
}

const ids = ({ outbox }: { outbox: Outbox }) => outbox.all().map((p) => p.id);
const text = (body: string) => fields({ body });

describe("the outboxes of one browser", () => {
  test("two tabs' edits both outlive them, and one tab takes them over", async () => {
    const { open, close } = browser();
    const [a, b] = [open("ann", "a"), open("ann", "b")];
    a.outbox.save("note-a", text("from a"), null);
    b.outbox.save("note-b", text("from b"), null);
    const c = open("ann", "c");
    await c.adopt();
    expect(ids(c)).toEqual([]);
    close("a");
    close("b");
    await c.adopt();
    expect(ids(c)).toEqual(["note-a", "note-b"]);
    const d = open("ann", "d");
    await d.adopt();
    expect(ids(d)).toEqual([]);
  });

  test("an account never takes another's, which wait for it", async () => {
    const { open, close } = browser();
    open("ann", "a").outbox.save("note-a", text("Ann's"), null);
    close("a");
    const bob = open("bob", "b");
    await bob.adopt();
    expect(ids(bob)).toEqual([]);
    const ann = open("ann", "c");
    await ann.adopt();
    expect(ids(ann)).toEqual(["note-a"]);
  });

  test("a list from before lists had names is taken over once", async () => {
    const { storage, open } = browser();
    new Outbox(storage).save("note-a", text("waiting"), null);
    const ann = open("ann", "a");
    await ann.adopt();
    expect(ids(ann)).toEqual(["note-a"]);
    expect(storage.getItem("pad-outbox")).toBeNull();
  });

  test("says which edits it took over in the same step, before anything can be typed over them", async () => {
    const { open, close } = browser();
    open("ann", "a").outbox.save("note-a", text("left"), null);
    const b = open("ann", "b");
    b.outbox.save("note-b", text("b's own"), null);
    const seen: string[] = [];
    const taken = (edits: readonly Pending[]) => {
      for (const { id } of edits) expect(ids(b)).toContain(id);
      seen.push(...edits.map((p) => p.id));
    };
    await b.adopt(null, taken);
    expect(seen).toEqual([]);
    close("a");
    await b.adopt("note-a", taken);
    expect(seen).toEqual([]);
    await b.adopt(null, taken);
    expect(seen).toEqual(["note-a"]);
  });

  test("an edit to a note that is busy, or to one with an edit waiting, stays for later", async () => {
    const { open, close } = browser();
    const a = open("ann", "a");
    for (const id of ["note-a", "note-b", "note-c"]) a.outbox.save(id, text("left"), null);
    close("a");
    const b = open("ann", "b");
    b.outbox.save("note-b", text("newer"), null);
    await b.adopt("note-a");
    expect(ids(b)).toEqual(["note-b", "note-c"]);
    expect(b.outbox.get("note-b")).toMatchObject({ fields: { body: "newer" } });
    b.outbox.settle(b.outbox.get("note-b")!, null, false);
    await b.adopt();
    expect(ids(b)).toEqual(["note-c", "note-a", "note-b"]);
  });

  test("what was typed before the account was known goes under its name", async () => {
    const { storage, open } = browser();
    const { outbox } = open(undefined, "a");
    outbox.save("note-a", text("typed"), null);
    outbox.keepAt(listKey("ann", "a"));
    expect(new Outbox(storage, listKey("ann", "a")).get("note-a")).toBeDefined();
    expect(storage.length).toBe(1);
  });

  test("a mangled list and a key of something else are left alone", async () => {
    const { storage, open } = browser();
    storage.setItem("pad-outbox:ann:x", "{not json");
    storage.setItem("pad-lang", "en");
    const ann = open("ann", "a");
    await ann.adopt();
    expect(ids(ann)).toEqual([]);
    expect(storage.length).toBe(2);
  });
});
