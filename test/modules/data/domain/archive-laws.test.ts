// The export archive's reader (src/modules/data/domain/archive.ts) as laws: generated archives, good and bad
// items mixed, every version form, and arbitrary JSON.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { ACTIVITY_ACTIONS } from "@/modules/activity/domain/activity";
import { ARCHIVE_FORMAT, ARCHIVE_VERSION, parseArchive } from "@/modules/data/domain/archive";

const timestamp = fc
  .date({ min: new Date("2020-01-01"), max: new Date("2030-01-01"), noInvalidDate: true })
  .map((d) => d.toISOString());
const text = fc.constantFrom<string>("", "Plan", "- [ ] one\n- [x] two", "Ünï cödé 😀");
const filled = fc.constantFrom<string>("Plan", "- [ ] one", "日本");
const kind = fc.constantFrom("note", "reference");
const tags = fc.array(fc.constantFrom("todo", "status:done", "a-b"), { maxLength: 3 });

const revision = fc.record(
  {
    title: text,
    body: text,
    tags,
    kind,
    author: fc.constantFrom("human", "claude-code"),
    updated_at: timestamp,
    added: fc.nat(5),
    removed: fc.nat(5),
  },
  { requiredKeys: ["title", "body", "tags", "kind", "author", "updated_at"] },
);

// Every field is optional but a body or a title with text in it: here, the body.
const note = fc.record(
  {
    id: fc.constantFrom("note-0001", "note-0002", "n_abcdefgh"),
    title: text,
    body: filled,
    tags,
    kind,
    author: fc.constantFrom("human", "codex"),
    created_at: timestamp,
    updated_at: timestamp,
    revisions: fc.array(revision, { maxLength: 2 }),
    parent_id: fc.option(fc.constant("note-0001"), { nil: null }),
    deleted_at: fc.option(timestamp, { nil: null }),
  },
  { requiredKeys: ["body"] },
);

const view = fc.record(
  {
    id: fc.constantFrom("view-0001", "v"),
    name: filled,
    query: fc.constantFrom("#todo", "kind:reference -#done"),
    layout: fc.option(fc.constantFrom("board", "table"), { nil: null }),
    options: fc.dictionary(fc.constantFrom("columns", "sort", "x"), fc.jsonValue(), {
      maxKeys: 2,
    }),
    created_at: timestamp,
    deleted_at: fc.option(timestamp, { nil: null }),
  },
  { requiredKeys: ["name", "query"] },
);

const pin = fc.record(
  { note_id: fc.constantFrom("note-0001", "x"), pinned_at: timestamp },
  {
    requiredKeys: ["note_id"],
  },
);

const activityDetail = fc.oneof(
  fc.constant(null),
  fc.record({ revision_index: fc.nat(4) }),
  fc.record({ via: fc.constant("note-0001") }),
  fc.record({ previous_parent_id: fc.option(fc.constant("note-0001"), { nil: null }) }),
  fc.record({
    previous: fc.record({
      name: filled,
      query: fc.constantFrom("#todo", "kind:reference"),
      layout: fc.option(fc.constantFrom("board", "table"), { nil: null }),
      options: fc.dictionary(fc.constantFrom("sort", "x"), fc.jsonValue(), { maxKeys: 2 }),
    }),
  }),
);

const activity = fc.record(
  {
    created_at: timestamp,
    author: fc.constantFrom("human", "claude-code"),
    action: fc.constantFrom(...ACTIVITY_ACTIONS),
    target: fc.constantFrom("note-0001", "view-0001"),
    detail: activityDetail,
    reviewed_at: fc.option(timestamp, { nil: null }),
  },
  { requiredKeys: ["created_at", "author", "action", "target"] },
);

const SHA = "0a".repeat(32);
const file = fc.record(
  {
    id: fc.constantFrom("file-0001", "f_abcdefgh"),
    name: fc.constantFrom("Relatório.pdf", "a.b.WEBP", "notes.txt"),
    sha256: fc.constant(SHA),
    created_at: timestamp,
  },
  { requiredKeys: ["id", "name", "sha256"] },
);

// Items each part refuses on its own.
const BAD = {
  note: [
    42,
    null,
    "text",
    [],
    { body: "x", kind: "diary" },
    { title: " ", body: "" },
    { body: "x", created_at: "yesterday" },
    { body: "x", tags: "a" },
    { id: "no", body: "x" },
    { body: "x", revisions: [{ title: 1 }] },
  ],
  view: [{ name: "", query: "q" }, { name: "n" }, 7, null, { name: "n", query: "q", options: 3 }],
  pin: [{}, { note_id: 3 }, "p", { note_id: "x", pinned_at: "soon" }],
  activity: [
    42,
    null,
    "x",
    { created_at: "yesterday", author: "human", action: "note.create", target: "n" },
    { created_at: "2026-09-29T10:00:00.000Z", author: "human", action: "note.nope", target: "n" },
    { created_at: "2026-09-29T10:00:00.000Z", author: "human", action: "note.create" },
    {
      created_at: "2026-09-29T10:00:00.000Z",
      author: "human",
      action: "note.edit",
      target: "n",
      detail: { revision_index: -1 },
    },
  ],
  file: [
    null,
    "file-0001",
    { id: "file-0001", name: "a.pdf" },
    { id: "file-0001", name: "a.pdf", sha256: SHA.toUpperCase() },
    { id: "../file-0001", name: "a.pdf", sha256: SHA },
    { id: "file-0001", name: "a.html", sha256: SHA },
    { id: "file-0001", name: "../a.pdf", sha256: SHA },
    { id: "file-0001", name: "a.pdf", sha256: SHA, created_at: "soon" },
  ],
};

/** A part's items in order, each good or one of the bad ones; good ones may carry a field from a newer version. */
const items = <T extends object>(good: fc.Arbitrary<T>, bad: unknown[]) =>
  fc.array(
    fc.oneof(
      { weight: 3, arbitrary: fc.record({ good, extra: fc.boolean() }) },
      fc.record({ bad: fc.constantFrom(...bad) }),
    ),
    { maxLength: 5 },
  );

type Item = { good: object; extra: boolean } | { bad: unknown };

type Form =
  | { form: "array" }
  | { form: "object"; version: number }
  | { form: "future"; ahead: number }
  | {
      form: "invalid";
      what: "version 0" | "fraction" | "string" | "no version" | "format" | "notes";
    };

type Input = {
  form: Form;
  notes: Item[];
  views: Item[];
  pins: Item[];
  activity: Item[];
  files: Item[];
  parts: boolean;
};

const written = (i: Item) =>
  "bad" in i ? i.bad : i.extra ? { ...i.good, added_by_a_newer_version: true } : i.good;

/** What an invalid form writes as its version; the last two break something else. */
const VERSIONS: Record<(Form & { form: "invalid" })["what"], unknown> = {
  "version 0": 0,
  fraction: 1.5,
  string: "2",
  "no version": undefined,
  format: ARCHIVE_VERSION,
  notes: ARCHIVE_VERSION,
};

function data({ form, notes, views, pins, activity: acts, files, parts }: Input): unknown {
  if (form.form === "array") return notes.map(written);
  const version =
    form.form === "object"
      ? form.version
      : form.form === "future"
        ? ARCHIVE_VERSION + form.ahead
        : VERSIONS[form.what];
  return {
    format: form.form === "invalid" && form.what === "format" ? "other-export" : ARCHIVE_FORMAT,
    version,
    exported_at: "2026-09-29T10:00:00.000Z",
    notes: form.form === "invalid" && form.what === "notes" ? {} : notes.map(written),
    ...(parts && {
      views: views.map(written),
      pins: pins.map(written),
      activity: acts.map(written),
      files: files.map(written),
    }),
    hook_selections: [],
  };
}

law("parseArchive: a good archive reads back whole, and a bad item costs only itself", {
  statement:
    "Every archive form this code knows (a version 1 array, a version 1 or 2 object) reads back with each good item as written, minus fields it doesn't know, in order; each bad item is rejected alone, named by its part and position; a newer version is refused as unsupported, anything not an archive as invalid.",
  authority: "src/modules/data/domain/archive.ts parseArchive, contracts/export-format.md",
  limits:
    "Items from generators of every field's shape, and a fixed set of bad items; messages aren't compared, only which items were rejected.",
  inputs: fc.record<Input>({
    form: fc.oneof(
      { weight: 2, arbitrary: fc.constant<Form>({ form: "array" }) },
      {
        weight: 4,
        arbitrary: fc.integer({ min: 1, max: ARCHIVE_VERSION }).map((v): Form => ({
          form: "object",
          version: v,
        })),
      },
      fc.integer({ min: 1, max: 5 }).map((a): Form => ({ form: "future", ahead: a })),
      fc
        .constantFrom<(Form & { form: "invalid" })["what"]>(
          "version 0",
          "fraction",
          "string",
          "no version",
          "format",
          "notes",
        )
        .map((what): Form => ({ form: "invalid", what })),
    ),
    notes: items(note, BAD.note),
    views: items(view, BAD.view),
    pins: items(pin, BAD.pin),
    activity: items(activity, BAD.activity),
    files: items(file, BAD.file),
    parts: fc.boolean(),
  }),
  runs: 300,
  states: [
    "v1-array",
    "v2",
    "mixed",
    "unknown-fields",
    "revisions",
    "activity",
    "files",
    "unsupported",
    "invalid",
  ],
  constructed: [
    {
      name: "a version 1 array with a bad note among good ones",
      enters: ["v1-array", "mixed"],
      input: {
        form: { form: "array" },
        notes: [
          { good: { body: "one" }, extra: false },
          { bad: { body: "x", kind: "diary" } },
          { good: { title: "two" }, extra: false },
        ],
        views: [],
        pins: [],
        activity: [],
        files: [],
        parts: false,
      },
    },
    {
      name: "a version 2 archive with history, views, pins, activity, files and a newer field",
      enters: ["v2", "unknown-fields", "revisions", "activity", "files"],
      input: {
        form: { form: "object", version: 2 },
        notes: [
          {
            good: {
              id: "note-0001",
              body: "now",
              revisions: [
                {
                  title: "",
                  body: "then",
                  tags: [],
                  kind: "note",
                  author: "human",
                  updated_at: "2026-09-29T10:00:00.000Z",
                },
              ],
            },
            extra: true,
          },
        ],
        views: [{ good: { name: "Open", query: "#todo", layout: null }, extra: false }],
        pins: [{ good: { note_id: "note-0001" }, extra: false }],
        activity: [
          {
            good: {
              created_at: "2026-09-29T10:00:00.000Z",
              author: "human",
              action: "note.create",
              target: "note-0001",
              detail: { revision_index: 0 },
              reviewed_at: null,
            },
            extra: true,
          },
        ],
        files: [{ good: { id: "file-0001", name: "a.pdf", sha256: SHA }, extra: true }],
        parts: true,
      },
    },
    {
      name: "a newer version",
      enters: ["unsupported"],
      input: {
        form: { form: "future", ahead: 1 },
        notes: [],
        views: [],
        pins: [],
        activity: [],
        files: [],
        parts: false,
      },
    },
    {
      name: "a version that isn't a whole number",
      enters: ["invalid"],
      input: {
        form: { form: "invalid", what: "fraction" },
        notes: [],
        views: [],
        pins: [],
        activity: [],
        files: [],
        parts: false,
      },
    },
  ],
  model: ({ form, notes, views, pins, activity: acts, files, parts }) => {
    if (form.form === "future") return { ok: false, code: "unsupportedFormat" };
    if (form.form === "invalid") return { ok: false, code: "invalidImport" };
    const read = (list: Item[]) => list.flatMap((i) => ("good" in i ? [i.good] : []));
    const rejected = (label: string, list: Item[]) =>
      list.flatMap((i, n) => ("bad" in i ? [`${label} ${n + 1}`] : []));
    const withParts = form.form === "object" && parts;
    return {
      ok: true,
      archive: {
        version: form.form === "array" ? 1 : form.version,
        notes: read(notes),
        views: withParts ? read(views) : [],
        pins: withParts ? read(pins) : [],
        activity: withParts ? read(acts) : [],
        files: withParts ? read(files) : [],
        hasActivity: withParts,
        rejected: [
          ...rejected("note", notes),
          ...(withParts
            ? [
                ...rejected("view", views),
                ...rejected("pin", pins),
                ...rejected("activity", acts),
                ...rejected("file", files),
              ]
            : []),
        ],
      },
    };
  },
  run: (input, reach) => {
    const { form, notes } = input;
    const all = [
      ...notes,
      ...(form.form === "object" && input.parts
        ? [...input.views, ...input.pins, ...input.activity, ...input.files]
        : []),
    ];
    if (form.form === "array") reach("v1-array");
    if (form.form === "object" && form.version === 2) reach("v2");
    if (form.form === "future") reach("unsupported");
    if (form.form === "invalid") reach("invalid");
    if (form.form === "array" || form.form === "object") {
      if (all.some((i) => "bad" in i) && all.some((i) => "good" in i)) reach("mixed");
      if (all.some((i) => "good" in i && i.extra)) reach("unknown-fields");
      const history = (i: Item) =>
        "good" in i && "revisions" in i.good && Array.isArray(i.good.revisions)
          ? i.good.revisions.length
          : 0;
      if (notes.some((i) => history(i) > 0)) reach("revisions");
      if (form.form === "object" && input.parts && input.activity.some((i) => "good" in i))
        reach("activity");
      if (form.form === "object" && input.parts && input.files.some((i) => "good" in i))
        reach("files");
    }
    const parsed = parseArchive(data(input));
    if (!parsed.ok) return { ok: false, code: parsed.code };
    const { rejected, ...rest } = parsed.archive;
    return { ok: true, archive: { ...rest, rejected: rejected.map((r) => r.item) } };
  },
});

law("parseArchive: any JSON is read or refused, never thrown", {
  statement:
    "For any JSON value, and any object shaped like an archive with arbitrary parts, parseArchive returns an answer: refused as invalid or unsupported, or read with every item of every list either kept or rejected.",
  authority: "src/modules/data/domain/archive.ts parseArchive",
  limits: "JSON values (what an upload parses to); no getters or prototypes.",
  inputs: fc.oneof(
    fc.jsonValue(),
    fc.record({
      format: fc.constantFrom(ARCHIVE_FORMAT, "x"),
      version: fc.oneof(fc.integer({ min: -1, max: 4 }), fc.jsonValue()),
      notes: fc.oneof(fc.array(fc.jsonValue(), { maxLength: 4 }), fc.jsonValue()),
      views: fc.array(fc.jsonValue(), { maxLength: 4 }),
      pins: fc.array(fc.jsonValue(), { maxLength: 4 }),
      activity: fc.oneof(fc.array(fc.jsonValue(), { maxLength: 4 }), fc.jsonValue()),
      files: fc.oneof(fc.array(fc.jsonValue(), { maxLength: 4 }), fc.jsonValue()),
    }),
  ),
  runs: 500,
  check: (value) => {
    const parsed = parseArchive(value);
    if (!parsed.ok) {
      expect(["invalidImport", "unsupportedFormat"]).toContain(parsed.code);
      return;
    }
    const { notes, views, pins, activity: acts, files, rejected } = parsed.archive;
    const fields: Record<string, unknown> = Array.isArray(value)
      ? { notes: value }
      : Object.fromEntries(Object.entries(value ?? {}));
    const sizes = ["notes", "views", "pins", "activity", "files"].map((part) => {
      const list = fields[part];
      return Array.isArray(list) ? list.length : 0;
    });
    const whole = rejected.filter((r) => !/ \d+$/.test(r.item)).length;
    const kept = [notes, views, pins, acts, files].reduce((n, list) => n + list.length, 0);
    expect(kept + rejected.length - whole).toBe(sizes.reduce((a, b) => a + b, 0));
  },
});
