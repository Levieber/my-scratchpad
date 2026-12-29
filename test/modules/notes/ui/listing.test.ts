import { describe, expect, test } from "bun:test";

import { serverNote as note } from "@test/modules/offline/ui/fake-server";

import { chosenTimeZone } from "@/app/ui/helpers/time-zone";
import {
  cardBody,
  daysLeft,
  dateTime,
  groupNotes,
  matchTags,
  parentsOf,
  preview,
  toggled,
  visibleFirst,
  chipTags,
  fitCount,
} from "@/modules/notes/ui/helpers/listing";

describe("preview", () => {
  test("leaves out what component blocks say to show", () => {
    const n = note({
      title: "Plan",
      body: [
        "Open work:",
        "```pad-view",
        "query: #todo",
        "```",
        "```pad-stat",
        'label = "Open"',
        'query = "#todo"',
        "```",
        "```pad-row",
        "[[items]]",
        'type = "pad-stat"',
        'label = "Done"',
        'query = "#done"',
        "```",
        "Then ship.",
      ].join("\n"),
    });
    expect(preview(n)).toBe("Open work: · Then ship.");
  });

  test("skips a first line that repeats the title", () => {
    const n = note({ title: "SEO checklist", body: "SEO checklist\n\nA generic checklist." });
    expect(preview(n)).toBe("A generic checklist.");
  });

  test("skips a heading that repeats the title, ignoring case", () => {
    const n = note({ title: "SEO checklist", body: "# seo Checklist\nBody" });
    expect(preview(n)).toBe("Body");
  });

  test("keeps a first line that differs from the title", () => {
    const n = note({ title: "Tasks", body: "- [ ] First\n- [x] Second" });
    expect(preview(n)).toBe("First · Second");
  });

  test("strips markdown syntax", () => {
    const n = note({
      body: "## Day one\n- [ ] **`robots.txt`** allows [crawling](https://x.dev)\n1. _one_\n> quote\n```ts\ncode\n```",
    });
    expect(preview(n)).toBe("Day one · robots.txt allows crawling · one · quote · code");
  });

  test("is cut to the given length with an ellipsis", () => {
    const n = note({ body: "a".repeat(50) });
    expect(preview(n, 10)).toBe("aaaaaaaaa…");
  });
});

describe("groupNotes", () => {
  // Local noon, so the day boundaries don't depend on the machine's time zone.
  const now = new Date(2026, 8, 25, 12).getTime();
  const daysAgo = (d: number) => new Date(2026, 8, 25 - d, 9).toISOString();

  test("groups into Today, Previous 7 days and Earlier, dropping empty groups", () => {
    const groups = groupNotes(
      [
        note({ id: "t", updated_at: daysAgo(0) }),
        note({ id: "w", updated_at: daysAgo(6) }),
        note({ id: "e", updated_at: daysAgo(7) }),
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.notes.map((n) => n.id)])).toEqual([
      ["Today", ["t"]],
      ["Previous 7 days", ["w"]],
      ["Earlier", ["e"]],
    ]);
  });

  test("starts today where the zone chosen in Settings does", () => {
    const at = "2026-09-25T02:00:00Z";
    const labels = (zone: string) => {
      chosenTimeZone.set(zone);
      const shown = [
        groupNotes([note({ updated_at: at })], Date.parse("2026-09-25T12:00:00Z"))[0]!.label,
        dateTime(at),
      ];
      chosenTimeZone.set("");
      return shown;
    };
    expect(labels("UTC")).toEqual(["Today", expect.stringContaining("9/25/2026, 2:00")]);
    expect(labels("America/Sao_Paulo")).toEqual([
      "Previous 7 days",
      expect.stringContaining("9/24/2026, 11:00"),
    ]);
  });

  test("keeps the API's order inside a group", () => {
    const groups = groupNotes(
      [note({ id: "a", updated_at: daysAgo(0) }), note({ id: "b", updated_at: daysAgo(0) })],
      now,
    );
    expect(groups).toEqual([
      {
        label: "Today",
        notes: [expect.objectContaining({ id: "a" }), expect.objectContaining({ id: "b" })],
      },
    ]);
  });
});

describe("visibleFirst", () => {
  const tags = ["a", "b", "c", "d"].map((tag, i) => ({ tag, count: 10 - i }));
  const among = (chosen: string[]) => (t: { tag: string }) => chosen.includes(t.tag);

  test("shows the first items up to the limit", () => {
    expect(visibleFirst(tags, 2, among([])).map((t) => t.tag)).toEqual(["a", "b"]);
  });

  test("always shows the selected ones, in their order", () => {
    expect(visibleFirst(tags, 2, among(["d", "a"])).map((t) => t.tag)).toEqual(["a", "b", "d"]);
  });
});

describe("matchTags", () => {
  // The API's order: most used first.
  const tags = ["todo", "photography", "go", "cargo", "Golang"].map((tag, i) => ({
    tag,
    count: 10 - i,
  }));
  const names = (text: string) => matchTags(tags, text).map((t) => t.tag);

  test("all of them for no text", () => {
    expect(names("  ")).toEqual(["todo", "photography", "go", "cargo", "Golang"]);
  });

  test("those holding the text, whatever its case, starting with it first", () => {
    expect(names("GO")).toEqual(["go", "Golang", "cargo"]);
  });

  test("a leading # is the tag's mark, not part of the text", () => {
    expect(names("#to")).toEqual(["todo", "photography"]);
  });

  test("none when nothing holds it", () => {
    expect(names("zzz")).toEqual([]);
  });
});

describe("toggled", () => {
  test("the one value pressed or released", () => {
    expect(toggled(["a"], ["a", "b"])).toBe("b");
    expect(toggled(["a", "b"], ["a"])).toBe("b");
    expect(toggled(["a"], ["a"])).toBeUndefined();
  });
});

describe("cardBody", () => {
  test("drops a first line repeating the title, and keeps the rest as markdown", () => {
    const n = note({ title: "Plan", body: "\n# Plan\n\n- [ ] **one**\n- [x] two" });
    expect(cardBody(n)).toBe("- [ ] **one**\n- [x] two");
  });

  test("stops at `lines` lines, but never inside a code fence", () => {
    const n = note({ title: "T", body: "a\nb\n```ts\nconst x = 1;\nmore\n```" });
    expect(cardBody(n, 4)).toBe("a\nb");
    expect(cardBody(n, 6)).toBe("a\nb\n```ts\nconst x = 1;\nmore\n```");
  });

  test("rules below the title are no front matter, so code left open between them is cut", () => {
    const n = note({ title: "T", body: "T\n---\n```\n---\nb\n```" });
    expect(cardBody(n, 4)).toBe("\n---");
  });

  test("a shorter fence inside a longer one is text, as the renderer reads it", () => {
    const n = note({ title: "T", body: "a\n````md\n```\nexample\n```\n````\nb" });
    expect(cardBody(n, 5)).toBe("a");
    expect(cardBody(n, 7)).toBe(n.body);
  });

  test("the lines lose the indent they share, so that items stay beside each other", () => {
    const card = (body: string) => cardBody(note({ title: "Trip", body: `Trip\n\n${body}\n` }));
    expect(card("\t- milk\n\t- bread")).toBe("- milk\n- bread");
    expect(card("\t- milk\n\n\t\t- oat\n- bread")).toBe("\t- milk\n\n\t\t- oat\n- bread");
    expect(card("\t## Day one\n\n\ttext")).toBe("## Day one\n\ntext");
    expect(card("\t## Day one\n- a")).toBe("## Day one\n- a");
  });

  test("a rule left first by the title doesn't hide the text up to the next one", () => {
    const card = cardBody(note({ title: "Trip", body: "# Trip\n\n---\nintro\n---\nmore" }));
    expect(card).toBe("\n---\nintro\n---\nmore");
    const matter = "---\nstatus: draft\n---\nHello";
    expect(cardBody(note({ title: "T", body: matter }))).toBe(matter);
  });

  test("an empty body has nothing to show", () => {
    expect(cardBody(note({ title: "T", body: "\n\n" }))).toBe("");
  });
});

describe("parentsOf", () => {
  test("names each page once, in order, but not the note they are shown in", () => {
    const notes = [
      note({ id: "a", parent_id: "house" }),
      note({ id: "b", parent_id: null }),
      note({ id: "c", parent_id: "trip" }),
      note({ id: "d", parent_id: "house" }),
    ];
    expect(parentsOf(notes)).toEqual(["house", "trip"]);
    expect(parentsOf(notes, "trip")).toEqual(["house"]);
  });
});

describe("daysLeft", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const day = 24 * 60 * 60 * 1000;

  test("counts whole days remaining, rounding up, and says today once elapsed", () => {
    expect(daysLeft(new Date(now + 29.2 * day).toISOString(), now)).toBe("30 days left");
    expect(daysLeft(new Date(now + 1.1 * day).toISOString(), now)).toBe("2 days left");
    expect(daysLeft(new Date(now + 0.5 * day).toISOString(), now)).toBe("1 day left");
    expect(daysLeft(new Date(now).toISOString(), now)).toBe("gone today");
    expect(daysLeft(new Date(now - day).toISOString(), now)).toBe("gone today");
  });
});

describe("chipTags", () => {
  const tags = ["a", "due:2030-01-01", "b", "status:doing", "c"].map((tag) => ({ tag }));
  test("offers plain tags, most used first, and never a property's value", () => {
    expect(chipTags(tags, []).map((x) => x.tag)).toEqual(["a", "b", "c"]);
  });
  test("keeps what is selected, first, even a property's value", () => {
    expect(chipTags(tags, ["status:doing", "c"]).map((x) => x.tag)).toEqual([
      "status:doing",
      "c",
      "a",
      "b",
    ]);
  });
  test("offers at most `cap` unselected ones", () => {
    expect(chipTags(tags, [], 2).map((x) => x.tag)).toEqual(["a", "b"]);
  });
});

describe("fitCount", () => {
  test("counts the widths that fit with their gaps, in order, and stops at the first that doesn't", () => {
    expect(fitCount([40, 40, 40], 100, 6)).toBe(2);
    expect(fitCount([40, 40, 40], 132, 6)).toBe(3);
    expect(fitCount([200, 10], 100, 6)).toBe(0);
    expect(fitCount([], 100, 6)).toBe(0);
  });
});
