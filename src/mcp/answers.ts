// What each tool answers, declared so an agent knows the fields before it calls. A set another
// version of the server may add to (an action, a problem's code) is a plain string here: clients
// refuse an answer that doesn't fit its schema.
import * as Schema from "effect/Schema";

import { ONBOARDING_STEPS, STARTER_NAMES } from "@/modules/docs/domain/onboarding";
import { FileList } from "@/modules/files/domain/schemas";
import { NoteOutline, NotePart } from "@/modules/notes/domain/parts";
import {
  FullRevision,
  Note,
  Progress,
  Revision,
  Space,
  Template,
  View,
  ViewSnapshot,
} from "@/shared/domain/domain";

const { String: Text, Boolean: Flag, Finite: Count } = Schema;
const Texts = Schema.Array(Text);
const maybe = Schema.optionalKey;
const orNull = Schema.NullOr;
const listOf = Schema.Array;

const Problem = Schema.Struct({
  code: Text,
  message: Text,
  component: maybe(Text),
  line: maybe(Count),
  position: maybe(Count),
  field: maybe(Text),
  item: maybe(Count),
  accepted: maybe(Texts),
  suggestion: maybe(Text),
});

const problems = maybe(
  listOf(Problem).annotate({
    description:
      "What was wrong with the call or with what it wrote, done all the same: fix what each names",
  }),
);

/** An answer's fields, and the problems any answer may tell. */
const answer = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.Struct({ ...fields, problems });

/** Where a write came from, without what isn't known. */
const origin = { client: maybe(Text), caller: maybe(Text), model: maybe(Text) };

const Result = Schema.Union([
  Schema.Struct({ type: Schema.Literal("number"), number: Count }),
  Schema.Struct({
    type: Schema.Literal("money"),
    amounts: listOf(Schema.Struct({ currency: Text, amount: Text })),
  }),
  Schema.Struct({ type: Schema.Literal("date"), date: Text }),
  Schema.Struct({ type: Schema.Literal("text"), text: Text }),
  Schema.Struct({ type: Schema.Literal("none") }),
]);

const Preview = Schema.Struct({
  id: Text,
  title: Text,
  tags: Texts,
  progress: maybe(Progress),
  parent_id: maybe(Text),
  space_id: maybe(Text),
  subpages: maybe(Count),
  computed: maybe(Schema.Record(Text, Result)),
  author: Text,
  ...origin,
  updated_at: Text,
  chars: maybe(Count),
  preview: Text,
});

const Named = Schema.Struct({ id: Text, title: Text });
const Totals = listOf(Schema.Struct({ name: Text, value: Result }));

const note = answer(Note.fields);
/** What an answer lacks of the note, and in words the call that reads it. */
const LeftOut = Schema.Struct({
  chars: Count,
  sections: maybe(Count),
  from_char: maybe(Count),
  next: Text,
});
const savedNote = { id: Text, title: Text, updated_at: Text };
const saved = answer(savedNote);
const view = answer(View.fields);

const { client: _client, caller: _caller, model: _model, ...revision } = Revision.fields;

const Entry = Schema.Struct({
  id: Count,
  created_at: Text,
  author: Text,
  ...origin,
  action: Text,
  target: Text,
  title: orNull(Text),
  detail: orNull(
    Schema.Struct({
      revision_id: maybe(Count),
      previous_parent_id: maybe(orNull(Text)),
      previous: maybe(ViewSnapshot),
      via: maybe(Text),
      renewed: maybe(Flag),
      address: maybe(Text),
    }),
  ),
  reviewed_at: orNull(Text),
});

const share = {
  note_id: Text,
  title: Text,
  token: Text,
  path: Text,
  url: Text,
  // A server from before the choice doesn't say.
  address: maybe(orNull(Text)),
  created_at: Text,
  via: orNull(Text),
};
const Share = Schema.Struct(share);
const Candidate = Schema.Struct({ id: Text, title: Text, shared: Flag });

const page = { name: Text, title: Text, summary: Text, group: Text };

const inTrash = { deleted_at: Text, purge_at: Text };

const Component = Schema.Struct({
  name: Text,
  version: Count,
  versions: listOf(Count),
  fence: Text,
  format: Text,
  summary: Text,
  nestable: Flag,
  fields: listOf(
    Schema.Struct({
      name: Text,
      type: Text,
      required: Flag,
      description: Text,
      values: maybe(Texts),
      default: maybe(Schema.Union([Text, Count, Flag])),
      most: maybe(Count),
      keys: maybe(Texts),
    }),
  ),
  examples: listOf(
    Schema.Struct({
      title: Text,
      block: Text,
      sample_data: maybe(listOf(Schema.Struct({ title: Text, tags: Texts }))),
    }),
  ),
});

const change = <F extends Schema.Top>(value: F) =>
  maybe(Schema.Struct({ from: orNull(value), to: value }));

export const ANSWERS = {
  scratchpad_search: answer({ notes: listOf(Preview) }),
  scratchpad_count: answer({ count: Count }),
  scratchpad_totals: answer({
    by: maybe(Text),
    totals: Totals,
    groups: listOf(Schema.Struct({ key: orNull(Text), totals: Totals })),
  }),
  scratchpad_get: Schema.Union([
    note,
    answer({ ...NoteOutline.fields, left_out: LeftOut }),
    answer({ ...NotePart.fields, left_out: maybe(LeftOut) }),
  ]),
  scratchpad_links: answer({
    backlinks: listOf(Preview),
    links: listOf(Schema.Struct({ target: Text, text: Text, note: orNull(Named) })),
  }),
  scratchpad_files: answer(FileList.fields),
  scratchpad_create: saved,
  scratchpad_append: saved,
  scratchpad_update: answer({
    ...savedNote,
    updated_links: maybe(listOf(Named)),
    left_out: maybe(Schema.Struct({ notes: Count, next: Text })),
  }),
  scratchpad_replace: saved,
  scratchpad_history: answer({ revisions: listOf(Schema.Struct({ ...revision, ...origin })) }),
  scratchpad_property_history: answer({
    changes: listOf(
      Schema.Struct({
        revision: Count,
        value: orNull(Text),
        delta: orNull(Text),
        date: Text,
        author: Text,
      }),
    ),
  }),
  scratchpad_revision: answer(FullRevision.fields),
  scratchpad_restore_revision: saved,
  scratchpad_diff: answer({
    note_id: Text,
    from: orNull(Revision),
    to: Revision,
    changes: Schema.Struct({ title: change(Text), tags: change(Texts) }),
    diff: Text,
  }),
  scratchpad_activity: answer({
    sessions: listOf(
      Schema.Struct({
        author: Text,
        ...origin,
        started_at: Text,
        ended_at: Text,
        entries: listOf(Entry),
      }),
    ),
  }),
  scratchpad_delete: answer({ deleted: Text, restorable_for_days: Count }),
  scratchpad_restore: saved,
  scratchpad_trash: answer({
    days: Count,
    notes: listOf(
      Schema.Struct({ id: Text, title: Text, tags: Texts, updated_at: Text, ...inTrash }),
    ),
    views: listOf(Schema.Struct({ ...View.fields, ...inTrash })),
  }),
  scratchpad_tags: answer({ tags: listOf(Schema.Struct({ tag: Text, count: Count })) }),
  scratchpad_properties: answer({
    properties: listOf(
      Schema.Struct({
        name: Text,
        types: Texts,
        notes: Count,
        values: listOf(Schema.Struct({ value: Text, count: Count })),
      }),
    ),
  }),
  scratchpad_components: Schema.Union([
    answer({
      dialect_version: Count,
      format: Text,
      rules: Texts,
      components: listOf(Component),
    }),
    answer({ components: listOf(Schema.Struct({ name: Text, summary: Text })) }),
  ]),
  scratchpad_docs: Schema.Union([
    answer({ pages: listOf(Schema.Struct(page)) }),
    answer({ ...page, lang: Text, advanced: orNull(Text), controls: Flag, app: Text }),
  ]),
  scratchpad_try: answer({
    found: orNull(listOf(Schema.Struct({ title: Text, tags: Texts }))),
    note: orNull(
      Schema.Record(Text, Schema.Unknown).annotate({
        description: "The text as a shared note's page shows it, with what each block comes to",
      }),
    ),
  }),
  scratchpad_submit_form: Schema.Union([
    answer({ ok: Schema.Literal(true), note: saved }),
    answer({
      ok: Schema.Literal(false),
      errors: listOf(
        Schema.Struct({
          field: Text,
          message: Text,
          rule: Text,
          params: maybe(Texts),
          within: maybe(Texts),
        }),
      ),
    }),
  ]),
  scratchpad_spaces: answer({ spaces: listOf(Space) }),
  scratchpad_onboarding: answer({
    steps: listOf(Schema.Struct({ name: Schema.Literals(ONBOARDING_STEPS), done: Flag })),
    dismissed: Flag,
    notes: listOf(Schema.Struct({ name: Schema.Literals(STARTER_NAMES), id: Text, title: Text })),
  }),
  scratchpad_starter_notes: answer({
    notes: listOf(
      Schema.Struct({
        name: Schema.Literals(STARTER_NAMES),
        id: Text,
        title: Text,
        created: Flag,
      }),
    ),
  }),
  scratchpad_templates: answer({ templates: listOf(Template) }),
  scratchpad_recurring: answer({
    recurring: listOf(
      Schema.Struct({
        id: Text,
        title: Text,
        cycle: orNull(Text),
        next: orNull(Text),
        until: orNull(Text),
        tz: orNull(Text),
        target: orNull(Named),
        runs: maybe(Flag),
        problems: maybe(listOf(Problem)),
      }),
    ),
  }),
  scratchpad_pins: answer({ notes: listOf(Preview) }),
  scratchpad_pin: answer({ pinned: Text }),
  scratchpad_unpin: answer({ unpinned: Text }),
  scratchpad_views: answer({ views: listOf(View) }),
  scratchpad_save_view: view,
  scratchpad_update_view: view,
  scratchpad_duplicate_view: view,
  scratchpad_delete_view: answer({ deleted: Text, restorable_for_days: Count }),
  scratchpad_restore_view: view,
  scratchpad_share_preview: answer({
    share: orNull(Share),
    embedded: listOf(Candidate),
    linked: listOf(Candidate),
    text_hidden: maybe(listOf(Candidate)),
  }),
  scratchpad_share: answer({
    share: Share,
    embedded: listOf(Share),
    linked: listOf(Share),
    text_hidden: maybe(listOf(Candidate)),
  }),
  scratchpad_renew_share: answer(share),
  scratchpad_unshare: answer({ unshared: maybe(Text), unshared_along: maybe(Text) }),
  scratchpad_shares: answer({ shares: listOf(Share) }),
};

export type ToolName = keyof typeof ANSWERS;

/**
 * What a program is told of `problems`, which any answer may have: what it takes to fix one, since
 * `message` doesn't always name the field or what is accepted. Some agents' programs give the model
 * the type of every answer, so what all of them repeat is paid for once a tool.
 */
const TOLD_PROBLEMS = {
  type: "array",
  items: {
    type: "object",
    properties: {
      message: { type: "string" },
      line: { type: "number" },
      field: { type: "string" },
      accepted: { type: "array", items: { type: "string" } },
      suggestion: { type: "string" },
    },
    required: ["message"],
  },
  description: "Done all the same: fix what each names",
};

/** The shape told of an answer. An object that doesn't say it is closed takes any other field. */
const told = (schema: Schema.Top): Record<string, unknown> =>
  JSON.parse(JSON.stringify(Schema.toJsonSchemaDocument(schema).schema), (key, value) => {
    if (key === "problems") return TOLD_PROBLEMS;
    return key === "additionalProperties" && value === true ? undefined : value;
  });

/**
 * An answer declared, not checked: a handler that doesn't fit it doesn't compile, and at run time
 * a server of another version may answer more or less. Checking would drop a field it added, or
 * tell an agent that a note it saved failed.
 */
export const declared = <Name extends ToolName>(name: Name) => {
  const shape = told(ANSWERS[name]);
  return Schema.Record(Text, Schema.Unknown).check(
    Schema.makeFilter(() => true, { toJsonSchema: () => shape }),
  ) as unknown as Schema.Codec<(typeof ANSWERS)[Name]["Type"], Record<string, unknown>>;
};
