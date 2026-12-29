import { describe, expect, test } from "bun:test";

import { noteProgress } from "@/modules/notes/domain/checklist";
import {
  readClock,
  isTemplateNote,
  localNow,
  renderTemplate,
  TEMPLATE_TAG,
} from "@/modules/notes/domain/templates";

const NOW = "2026-03-02T09:05:44-03:00";
const base = {
  title: "Meeting {{date}}",
  body: "At {{time}} on {{datetime}}\n# {{title}}",
  tags: [],
};

describe("readClock", () => {
  test("reads the digits an offset string was written with, not UTC", () => {
    expect(readClock("2026-03-02T23:30:00-03:00")).toEqual({ date: "2026-03-02", time: "23:30" });
  });
  test("shows another instant in UTC", () => {
    expect(readClock("2026-03-02T23:30:00Z")).toEqual({ date: "2026-03-02", time: "23:30" });
    expect(readClock("March 2, 2026 10:00 UTC")).toEqual({ date: "2026-03-02", time: "10:00" });
  });
  test("what can't be read is not readable", () => {
    expect(readClock("soon")).toBeUndefined();
    expect(readClock("2026-13-45T25:99:00Z")).toBeUndefined();
    expect(readClock(NOW)).toBeDefined();
  });
});

describe("renderTemplate", () => {
  test("fills date, time, datetime and title", () => {
    expect(renderTemplate(base, NOW)).toEqual({
      title: "Meeting 2026-03-02",
      body: "At 09:05 on 2026-03-02 09:05\n# Meeting 2026-03-02",
      tags: [],
    });
  });

  test("a given title is the new note's and what {{title}} reads", () => {
    const made = renderTemplate(base, NOW, { title: "Sprint review" });
    expect(made.title).toBe("Sprint review");
    expect(made.body).toContain("# Sprint review");
  });

  test("leaves other tokens as written", () => {
    const made = renderTemplate(
      { title: "t", body: "{{name}} {{ unknown }} {{{date}}} {% x %}", tags: [] },
      NOW,
    );
    expect(made.body).toBe("{{name}} {{ unknown }} {2026-03-02} {% x %}");
  });

  test("tolerates spaces inside the braces", () => {
    expect(renderTemplate({ title: "{{ date }}", body: "", tags: [] }, NOW).title).toBe(
      "2026-03-02",
    );
  });

  test("a given body replaces the template's; an empty one doesn't", () => {
    expect(renderTemplate(base, NOW, { body: "mine {{date}}" }).body).toBe("mine 2026-03-02");
    expect(renderTemplate(base, NOW, { body: "" }).body).toContain("At 09:05");
  });

  test("keeps the template's tags without kind:template, joined by the given ones", () => {
    const made = renderTemplate({ ...base, tags: [TEMPLATE_TAG, "meeting", "Weekly"] }, NOW, {
      tags: ["meeting", " Extra ", TEMPLATE_TAG],
    });
    expect(made.tags).toEqual(["meeting", "weekly", "extra"]);
  });
});

describe("a template", () => {
  test("is a note tagged kind:template, not #template", () => {
    expect(isTemplateNote({ tags: ["KIND:Template"] })).toBe(true);
    expect(isTemplateNote({ tags: ["template"] })).toBe(false);
  });

  test("shows no checklist progress, while the same body elsewhere does", () => {
    const body = "- [x] a\n- [ ] b";
    expect(noteProgress({ tags: [TEMPLATE_TAG], body })).toEqual({ done: 0, total: 0 });
    expect(noteProgress({ tags: [], body })).toEqual({ done: 1, total: 2 });
  });
});

describe("localNow", () => {
  test("is the clock of the zone asked for, which readClock reads back", () => {
    const at = new Date("2026-03-03T02:30:05Z");
    expect(localNow("America/Sao_Paulo", at)).toBe("2026-03-02T23:30:05-03:00");
    expect(localNow("Asia/Kolkata", at)).toBe("2026-03-03T08:00:05+05:30");
    expect(localNow("America/St_Johns", at)).toBe("2026-03-02T23:00:05-03:30");
    expect(localNow("UTC", new Date("2026-03-03T00:00:00.900Z"))).toBe("2026-03-03T00:00:00+00:00");
    expect(readClock(localNow("America/Sao_Paulo", at))).toEqual({
      date: "2026-03-02",
      time: "23:30",
    });
  });
});
