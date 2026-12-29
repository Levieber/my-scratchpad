import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";
// Checklists as laws: which lines of a body are tasks (src/modules/notes/domain/checklist.ts) and what ticking
// one does (src/modules/editor/ui/helpers/checklist-edit.ts), on bodies built from lines whose role is known.
import { law } from "@test/laws";
import * as fc from "fast-check";

import { toggleTask } from "@/modules/editor/ui/helpers/checklist-edit";
import { progress, tasks } from "@/modules/notes/domain/checklist";
import { asPageReads } from "@/modules/notes/domain/task-text";

/** A line of a body, and what it is outside a code fence. */
type Row =
  | { kind: "task"; indent: string; marker: string; box: " " | "x" | "X"; rest: string }
  /** A checkbox with nothing after it: a template's place to type, not a task. */
  | { kind: "placeholder"; text: string }
  | { kind: "text"; text: string }
  /** A fence line: opens a fence, or closes one of its character at most as long. */
  | { kind: "fence"; char: "`" | "~"; length: number; info: string };

const anyRow: fc.Arbitrary<Row> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("task" as const),
      indent: fc.constantFrom("", "  "),
      marker: fc.constantFrom("-", "*", "+", "1.", "2)"),
      box: fc.constantFrom(" " as const, "x" as const, "X" as const),
      rest: fc.constantFrom("buy milk", "[ ] nested-looking", "ship it  "),
    }),
  },
  fc.record({
    kind: fc.constant("placeholder" as const),
    text: fc.constantFrom("- [ ]", "- [ ]   ", "* [x] "),
  }),
  fc.record({
    kind: fc.constant("text" as const),
    // A backtick fence's info string can't hold a backtick, so "```a`b" opens nothing.
    text: fc.constantFrom(
      "",
      "plain",
      "-[ ] no space",
      "[ ] bare",
      "- not a task",
      "x ``` y",
      "```a`b",
    ),
  }),
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("fence" as const),
      char: fc.constantFrom("`" as const, "~" as const),
      length: fc.integer({ min: 3, max: 5 }),
      info: fc.constantFrom("", "", "js"),
    }),
  },
);

const line = (r: Row) =>
  r.kind === "task"
    ? `${r.indent}${r.marker} [${r.box}] ${r.rest}`
    : r.kind === "fence"
      ? r.char.repeat(r.length) + r.info
      : r.text;

type State =
  | "fenced-task"
  | "tilde-fence"
  | "shorter-fence-inside"
  | "unclosed-fence"
  | "placeholder"
  | "upper-x";

/** The tasks, by line, as a reader of the markdown sees them: none inside a fence. */
function expectedTasks(rows: Row[], reach: (state: State) => void = () => {}) {
  let open: { char: string; length: number } | null = null;
  const found: { line: number; done: boolean; row: Row & { kind: "task" } }[] = [];
  rows.forEach((r, i) => {
    if (r.kind === "fence" && r.char === "~") reach("tilde-fence");
    if (open) {
      if (r.kind === "task") reach("fenced-task");
      if (r.kind === "fence" && !r.info && r.char === open.char) {
        if (r.length < open.length) reach("shorter-fence-inside");
        else open = null;
      }
    } else if (r.kind === "fence") open = { char: r.char, length: r.length };
    else if (r.kind === "placeholder") reach("placeholder");
    else if (r.kind === "task") {
      if (r.box === "X") reach("upper-x");
      found.push({ line: i, done: r.box !== " ", row: r });
    }
  });
  if (open) reach("unclosed-fence");
  return found;
}

law("checklists: the tasks are the checkboxes outside code, and a tick changes only its own", {
  statement:
    "tasks() lists every checkbox item with text outside code fences, in order; progress counts them; toggleTask(body, n) flips the nth task's box and changes no other byte, changing `done` by one; toggling twice gives the body back, except that a box ticked as [X] comes back as [x]; any other n changes nothing (null).",
  authority:
    "src/modules/notes/domain/checklist.ts, src/modules/editor/ui/helpers/checklist-edit.ts",
  limits:
    "Bodies of up to 14 lines from a fixed set whose role is known; fences start at the line's first column.",
  inputs: fc.array(anyRow, { maxLength: 14 }),
  runs: 300,
  states: [
    "fenced-task",
    "tilde-fence",
    "shorter-fence-inside",
    "unclosed-fence",
    "placeholder",
    "upper-x",
  ],
  constructed: [
    {
      name: "a task inside a backtick fence, and one after it",
      enters: ["fenced-task"],
      input: [
        { kind: "fence", char: "`", length: 3, info: "md" },
        { kind: "task", indent: "", marker: "-", box: " ", rest: "example" },
        { kind: "fence", char: "`", length: 3, info: "" },
        { kind: "task", indent: "", marker: "-", box: "x", rest: "real" },
      ],
    },
    {
      name: "a shorter fence inside a longer tilde fence is only text",
      enters: ["tilde-fence", "shorter-fence-inside", "fenced-task"],
      input: [
        { kind: "fence", char: "~", length: 4, info: "" },
        { kind: "fence", char: "~", length: 3, info: "" },
        { kind: "task", indent: "", marker: "*", box: " ", rest: "still code" },
        { kind: "fence", char: "~", length: 4, info: "" },
        { kind: "task", indent: "  ", marker: "1.", box: " ", rest: "outside" },
      ],
    },
    {
      name: "a fence never closed hides the rest",
      enters: ["unclosed-fence", "fenced-task"],
      input: [
        { kind: "task", indent: "", marker: "-", box: " ", rest: "before" },
        { kind: "fence", char: "`", length: 3, info: "" },
        { kind: "task", indent: "", marker: "-", box: " ", rest: "after" },
      ],
    },
    {
      name: "a placeholder and a task ticked with a capital X",
      enters: ["placeholder", "upper-x"],
      input: [
        { kind: "placeholder", text: "- [ ]" },
        { kind: "task", indent: "", marker: "-", box: "X", rest: "done" },
      ],
    },
  ],
  model: (rows) => {
    const found = expectedTasks(rows);
    const done = found.filter((t) => t.done).length;
    const withLine = (i: number, text: string) =>
      rows.map((r, j) => (j === i ? text : line(r))).join("\n");
    return {
      tasks: found.map(({ line: l, done: d }) => ({ line: l, done: d })),
      progress: { done, total: found.length },
      toggles: found.map(({ line: i, done: d, row: task }) => ({
        body: withLine(i, line({ ...task, box: d ? " " : "x" })),
        done: done + (d ? -1 : 1),
        twice: withLine(i, line({ ...task, box: d ? "x" : " " })),
      })),
      beyond: [null, null],
    };
  },
  run: (rows, reach) => {
    expectedTasks(rows, reach);
    const body = rows.map(line).join("\n");
    const found = tasks(body);
    return {
      tasks: found,
      progress: progress(body),
      toggles: found.map((_, n) => {
        const once = toggleTask(body, n);
        if (once === null) return { body: once };
        return { body: once, done: progress(once).done, twice: toggleTask(once, n) };
      }),
      beyond: [toggleTask(body, found.length), toggleTask(body, -1)],
    };
  },
});

/** Whether each box the Read view's parser finds is ticked, in order. */
const boxes = (blocks: readonly BlockNode[]): boolean[] =>
  blocks.flatMap((block) =>
    block.type === "list"
      ? block.items.flatMap((item) => [
          ...(item.checked === undefined ? [] : [item.checked]),
          ...boxes(item.children),
        ])
      : [],
  );

type Fenced = "task-in-code" | "indented-backticks-are-text" | "fence-in-item";

law("checklists: the tasks counted are the boxes the Read view shows", {
  statement:
    "tasks() finds as many tasks as the Read view's parser finds boxes in the text it is given, ticked alike and in the same order, wherever a code fence is indented.",
  authority: "src/modules/notes/domain/checklist.ts, src/modules/notes/domain/task-text.ts",
  limits:
    "Bodies of up to 8 lines from a fixed set, without definitions, which the parser finds in code too, or lists that start past 1, which it reads in its own way right below code left open: checklist.test.ts has examples of both.",
  inputs: fc.array(
    fc.constantFrom(
      "- [ ] a",
      "- [x] b",
      "  - [ ] c",
      "    - [x] d",
      "      - [ ] e",
      "- item",
      "1. step",
      "  - sub",
      "- - sub",
      "-",
      "* * *",
      "# title",
      "> quote",
      "",
      "",
      "",
      "text",
      "  text",
      "    code",
      "~~~",
      "    ~~~",
      "- ```",
      "```",
      "```",
      "  ```",
      "   ```",
      "    ```",
      "    ```",
      "      ```",
      "\t- [ ] f",
      "\t\t- [x] g",
      "\t\t\t- [ ] h",
      "\t\t\t\t- [x] i",
      "\t- sub",
      "-\ttab",
      "-\t- ```",
      "-\t```",
      "\ttext",
      "\t```",
      "\t```",
      "\t\t```",
      " \t```",
      "\t\t\t\t```",
      "-\t```",
    ),
    { maxLength: 8 },
  ),
  runs: 2000,
  states: ["task-in-code", "indented-backticks-are-text", "fence-in-item"],
  constructed: [
    {
      name: "backticks too far in to open code, above a task",
      enters: ["indented-backticks-are-text"],
      input: ["- [x] b", "", "text", "    ```", "", "- [ ] a"],
    },
    {
      name: "the same backticks inside a step, where they do",
      enters: ["fence-in-item", "task-in-code"],
      input: ["1. step", "    ```", "    - [x] d", "    ```", "- [ ] a"],
    },
  ],
  model: (lines) => boxes(parseMarkdown(asPageReads(lines.join("\n")).text).children),
  run: (lines, reach: (state: Fenced) => void) => {
    const body = lines.join("\n");
    const found = tasks(body);
    const { children } = parseMarkdown(asPageReads(body).text);
    if (found.length < lines.filter((text) => text.includes("[")).length) reach("task-in-code");
    if (lines.includes("    ```") && !JSON.stringify(children).includes('"code"'))
      reach("indented-backticks-are-text");
    if (children.some((b) => b.type === "list" && JSON.stringify(b).includes('"code"')))
      reach("fence-in-item");
    return found.map(({ done }) => done);
  },
});
