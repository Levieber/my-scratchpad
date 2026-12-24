import { afterEach, describe, expect, test } from "bun:test";

import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";

import type { UserStoreShape } from "@/app/storage/store";
import { MAX_CATCH_UP } from "@/modules/notes/storage/recurring";

let fixture: Awaited<ReturnType<typeof testStore>> | undefined;

// A store whose clock starts on 2026-03-10 at noon UTC.
async function clocked() {
  fixture = await testStore("2026-03-10T12:00:00.000Z");
  const { run, advance } = fixture;
  const store = <A, E>(f: (store: UserStoreShape) => Effect.Effect<A, E>) =>
    run(Effect.flatMap(ownerStore, f));
  return { store, advance };
}

afterEach(async () => {
  await fixture?.dispose();
  fixture = undefined;
});

const rule = (tags: string[], extra: { title?: string; body?: string } = {}) => ({
  title: extra.title ?? "Rent {{date}}",
  body: extra.body ?? "Pay on {{date}}",
  tags: ["kind:template", ...tags],
});

describe("generating due notes", () => {
  test("creates the note from the template on its next day and advances next", async () => {
    const { store } = await clocked();
    const tpl = await store((s) =>
      s.create(rule(["every:monthly", "next:2026-03-10", "amount:-900"])),
    );
    const made = await store((s) => s.runRecurring("UTC"));
    expect(made).toHaveLength(1);
    const note = made[0]!;
    expect(note.title).toBe("Rent 2026-03-10");
    expect(note.body).toBe("Pay on 2026-03-10");
    expect(note.author).toBe("schedule");
    expect(note.tags).toContain("amount:-900");
    expect(note.tags).toContain("date:2026-03-10");
    for (const gone of ["kind:template", "every:monthly", "next:2026-03-10"])
      expect(note.tags).not.toContain(gone);
    const after = await store((s) => s.get(tpl.id));
    expect(after.tags).toContain("next:2026-04-10");
    expect(after.tags).not.toContain("next:2026-03-10");
    // Idempotent: nothing is due now.
    expect(await store((s) => s.runRecurring("UTC"))).toEqual([]);
  });

  test("the entry and the template's advance are recorded under the schedule, unfolded", async () => {
    const { store } = await clocked();
    const tpl = await store((s) => s.create(rule(["every:weekly", "next:2026-03-10"])));
    await store((s) => s.runRecurring("UTC"));
    const revisions = await store((s) => s.revisions(tpl.id));
    expect(revisions.map((r) => r.author)).toEqual(["schedule", "human"]);
    const log = await store((s) => s.activity({}));
    expect(JSON.stringify(log)).toContain("note.create");
  });

  test("catches up missed cycles, each with its own date", async () => {
    const { store } = await clocked();
    await store((s) => s.create(rule(["every:daily", "next:2026-03-07"])));
    const made = await store((s) => s.runRecurring("UTC"));
    expect(made.map((n) => n.title).toSorted()).toEqual([
      "Rent 2026-03-07",
      "Rent 2026-03-08",
      "Rent 2026-03-09",
      "Rent 2026-03-10",
    ]);
  });

  test("a typo far in the past makes at most MAX_CATCH_UP notes per run, then goes on", async () => {
    const { store } = await clocked();
    await store((s) => s.create(rule(["every:daily", "next:1990-01-01"])));
    expect(await store((s) => s.runRecurring("UTC"))).toHaveLength(MAX_CATCH_UP);
    expect(await store((s) => s.runRecurring("UTC"))).toHaveLength(MAX_CATCH_UP);
  });

  test("nothing before its day, and not after until", async () => {
    const { store } = await clocked();
    await store((s) => s.create(rule(["every:monthly", "next:2026-03-11"], { title: "later" })));
    expect(await store((s) => s.runRecurring("UTC"))).toEqual([]);

    const ending = await store((s) =>
      s.create(rule(["every:daily", "next:2026-03-09", "until:2026-03-10"], { title: "Sub" })),
    );
    const made = await store((s) => s.runRecurring("UTC"));
    expect(made.filter((n) => n.title === "Sub")).toHaveLength(2);
    const done = await store((s) => s.get(ending.id));
    expect(done.tags.some((t) => t.startsWith("next:"))).toBe(false);
    expect(await store((s) => s.runRecurring("UTC"))).toEqual([]);
  });

  test("the day is read in the rule's tz, else the default", async () => {
    const { store } = await clocked();
    // 12:00 UTC on the 10th is already the 11th in Auckland and still the 10th in Los Angeles.
    await store((s) =>
      s.create(rule(["every:monthly", "next:2026-03-11", "tz:Pacific/Auckland"], { title: "A" })),
    );
    await store((s) =>
      s.create(
        rule(["every:monthly", "next:2026-03-11", "tz:America/Los_Angeles"], { title: "L" }),
      ),
    );
    await store((s) =>
      s.create(rule(["every:monthly", "next:2026-03-11", "tz:Not/AZone"], { title: "Bad" })),
    );
    const made = await store((s) => s.runRecurring("UTC"));
    expect(made.map((n) => n.title)).toEqual(["A"]);
    const viaDefault = await store((s) => s.runRecurring("Pacific/Auckland"));
    expect(viaDefault.map((n) => n.title)).toEqual(["Bad"]);
  });

  test("a trashed template is paused, and runs again once restored", async () => {
    const { store } = await clocked();
    const tpl = await store((s) => s.create(rule(["every:monthly", "next:2026-03-10"])));
    await store((s) => s.delete(tpl.id));
    expect(await store((s) => s.runRecurring("UTC"))).toEqual([]);
    expect(await store((s) => s.recurring)).toEqual([]);
    await store((s) => s.restore(tpl.id));
    expect(await store((s) => s.runRecurring("UTC"))).toHaveLength(1);
  });

  test("a rule without a readable cycle or next makes nothing, and is listed with why", async () => {
    const { store } = await clocked();
    await store((s) => s.create(rule(["every:fortnightly", "next:2026-03-01"])));
    await store((s) => s.create(rule(["every:daily", "next:soon"])));
    await store((s) => s.create(rule(["every:daily"])));
    const listed = await store((s) => s.recurring);
    const why = listed.flatMap(({ runs, problems }) =>
      problems.map(({ code, field }) => `${runs} ${code} ${field}`),
    );
    expect(new Set(why)).toEqual(
      new Set([
        "false scheduleInvalid every",
        "false scheduleInvalid next",
        "false scheduleMissing next",
      ]),
    );
    expect(await store((s) => s.runRecurring("UTC"))).toEqual([]);
  });

  test("a month-end rule clamps, and the anchor brings it back to the 31st", async () => {
    const { store } = await clocked();
    const tpl = await store((s) => s.create(rule(["every:monthly", "next:2026-01-31"])));
    const made = await store((s) => s.runRecurring("UTC"));
    expect(made.map((n) => n.title).toSorted()).toEqual(["Rent 2026-01-31", "Rent 2026-02-28"]);
    const tags = (await store((s) => s.get(tpl.id))).tags;
    expect(tags).toContain("next:2026-03-31");
    expect(tags).toContain("anchor:31");
    expect(made.every((n) => !n.tags.some((t) => t.startsWith("anchor:")))).toBe(true);
    // Skipping steps from the anchor too, and a rule whose day never clamps gets no anchor.
    const skipped = await store((s) => s.skipRecurring(tpl.id, "human"));
    expect(skipped.tags).toContain("next:2026-04-30");
    const plain = await store((s) => s.create(rule(["every:monthly", "next:2026-05-15"])));
    expect((await store((s) => s.skipRecurring(plain.id, "human"))).tags.join()).not.toContain(
      "anchor",
    );
  });
});

describe("where it goes", () => {
  test("into: a page by id or title, else the template's parent, else the top", async () => {
    const { store } = await clocked();
    const page = await store((s) => s.create({ title: "Finances", body: "x" }));
    const other = await store((s) => s.create({ title: "Archive", body: "x" }));
    await store((s) =>
      s.create(rule(["every:monthly", "next:2026-03-10", `into:${page.id}`], { title: "ById" })),
    );
    await store((s) =>
      s.create(rule(["every:monthly", "next:2026-03-10", "into:archive"], { title: "ByTitle" })),
    );
    await store((s) =>
      s.create({
        ...rule(["every:monthly", "next:2026-03-10"], { title: "Child" }),
        parent_id: other.id,
      }),
    );
    await store((s) => s.create(rule(["every:monthly", "next:2026-03-10"], { title: "Top" })));
    const made = await store((s) => s.runRecurring("UTC"));
    const parentOf = (title: string) => made.find((n) => n.title === title)!.parent_id;
    expect(parentOf("ById")).toBe(page.id);
    expect(parentOf("ByTitle")).toBe(other.id);
    expect(parentOf("Child")).toBe(other.id);
    expect(parentOf("Top")).toBeNull();
  });

  // The same rule as `pad-form`'s `into`: any case, not only ASCII's, and outer spaces aside.
  test("into: a title with accented capitals names its page", async () => {
    const { store } = await clocked();
    const page = await store((s) => s.create({ title: "FINANÇAS", body: "x" }));
    await store((s) => s.create(rule(["every:monthly", "next:2026-06-01", "into:finanças"])));
    const [listed] = await store((s) => s.recurring);
    expect(listed?.target).toEqual({ id: page.id, title: "FINANÇAS" });
  });

  test("an into: that names no live page runs nothing rather than writing elsewhere", async () => {
    const { store } = await clocked();
    const gone = await store((s) => s.create({ title: "Gone", body: "x" }));
    await store((s) => s.delete(gone.id));
    await store((s) => s.create(rule(["every:monthly", "next:2026-03-10", "into:nowhere"])));
    await store((s) => s.create(rule(["every:monthly", "next:2026-03-10", `into:${gone.id}`])));
    expect(await store((s) => s.runRecurring("UTC"))).toEqual([]);
    const listed = await store((s) => s.recurring);
    expect(listed.map((r) => r.target)).toEqual([null, null]);
    expect(listed.map((r) => r.problems.map(({ code }) => code))).toEqual([
      ["scheduleTarget"],
      ["scheduleTarget"],
    ]);
  });
});

describe("listing and skipping", () => {
  test("lists active rules with cycle, next, until, tz and the resolved target", async () => {
    const { store } = await clocked();
    const page = await store((s) => s.create({ title: "Finances", body: "x" }));
    const tpl = await store((s) =>
      s.create(
        rule(["every:3m", "next:2026-06-01", "until:2027-01-01", "tz:UTC", "into:finances"], {
          title: "Plan",
        }),
      ),
    );
    expect(await store((s) => s.recurring)).toEqual([
      {
        id: tpl.id,
        title: "Plan",
        cycle: "3m",
        next: "2026-06-01",
        until: "2027-01-01",
        tz: "utc", // tags are lower case; a zone name reads either way
        target: { id: page.id, title: "Finances" },
        runs: true,
        problems: [],
      },
    ]);
  });

  test("skip advances next one cycle without a note, as the caller, unfolded", async () => {
    const { store } = await clocked();
    const tpl = await store((s) => s.create(rule(["every:weekly", "next:2026-03-10"])));
    const after = await store((s) => s.skipRecurring(tpl.id, "ana"));
    expect(after.tags).toContain("next:2026-03-17");
    const revisions = await store((s) => s.revisions(tpl.id));
    expect(revisions[0]!.author).toBe("ana");
    expect(await store((s) => s.runRecurring("UTC"))).toEqual([]);
  });

  test("create now makes the next note whatever the day, as the schedule, the revision the caller's", async () => {
    const { store } = await clocked();
    const tpl = await store((s) => s.create(rule(["every:monthly", "next:2026-06-01"])));
    const made = await store((s) => s.runRecurringNow(tpl.id, "ana"));
    expect(made).toMatchObject({ title: "Rent 2026-06-01", author: "schedule" });
    const after = await store((s) => s.get(tpl.id));
    expect(after.tags).toContain("next:2026-07-01");
    expect((await store((s) => s.revisions(tpl.id)))[0]!.author).toBe("ana");
    const plain = await store((s) => s.create({ title: "x", body: "y" }));
    expect((await store((s) => Effect.flip(s.runRecurringNow(plain.id, "ana"))))._tag).toBe(
      "RecurringNotFound",
    );
  });

  test("create now is refused, making nothing, when into: names no live page", async () => {
    const { store } = await clocked();
    const tpl = await store((s) =>
      s.create(rule(["every:monthly", "next:2026-06-01", "into:nowhere"])),
    );
    expect((await store((s) => Effect.flip(s.runRecurringNow(tpl.id, "ana"))))._tag).toBe(
      "RecurringTargetMissing",
    );
    expect((await store((s) => s.get(tpl.id))).tags).toContain("next:2026-06-01");
  });

  test("skip past until ends the rule; a note that isn't a rule is recurringNotFound", async () => {
    const { store } = await clocked();
    const tpl = await store((s) =>
      s.create(rule(["every:daily", "next:2026-03-10", "until:2026-03-10"])),
    );
    const ended = await store((s) => s.skipRecurring(tpl.id, "human"));
    expect(ended.tags.some((t) => t.startsWith("next:"))).toBe(false);
    const plain = await store((s) => s.create({ title: "x", body: "y" }));
    const err = await store((s) => Effect.flip(s.skipRecurring(plain.id, "human")));
    expect(err._tag).toBe("RecurringNotFound");
  });
});
