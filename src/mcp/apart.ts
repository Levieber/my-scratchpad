// Which arguments of a tool can't go together. What the tool's description says of it and the
// refusal both come from here, so an agent is never refused for what it wasn't told.
import * as Effect from "effect/Effect";

import { ApiError } from "@/client/client";

import type { ToolName } from "./answers";

type Apart = Readonly<Record<string, readonly string[]>>;

/**
 * For each tool with two or more arguments that may be left out, every one of them, with those
 * before it that it can't go with: a pair is said once, and `[]` says that somebody looked.
 * `model` goes with anything (tools.ts adds it).
 */
export const APART: Partial<Record<ToolName, Apart>> = {
  scratchpad_search: {
    query: [],
    tags: [],
    author: [],
    client: [],
    caller: [],
    model: [],
    parent: [],
    space: [],
    pages: [],
    records: [],
    tz: [],
    sort: [],
    formula: [],
    input: [],
    limit: [],
    offset: [],
  },
  scratchpad_count: {
    query: [],
    tags: [],
    author: [],
    client: [],
    caller: [],
    model: [],
    parent: [],
    space: [],
    pages: [],
    records: [],
    tz: [],
  },
  scratchpad_totals: { query: [], group: [], formula: [], input: [], sort: [], tz: [] },
  scratchpad_get: {
    section: [],
    lines: ["section"],
    from_char: [],
    full: ["section", "lines", "from_char"],
  },
  scratchpad_create: {
    id: [],
    body: [],
    title: [],
    tags: [],
    parent_id: [],
    template: [],
    now: [],
  },
  scratchpad_update: {
    title: [],
    body: [],
    tags: [],
    parent_id: [],
    if_match: [],
    update_links: [],
  },
  scratchpad_property_history: {
    date: [],
    since: [],
    until: [],
    author: [],
    order: [],
    limit: [],
    tz: [],
  },
  scratchpad_diff: { since: [], from: ["since"], to: [] },
  scratchpad_activity: {
    author: [],
    client: [],
    caller: [],
    model: [],
    since: [],
    target: [],
    reviewed: [],
    limit: [],
    offset: [],
  },
  scratchpad_docs: { query: [], page: ["query"], lang: [] },
  scratchpad_try: { body: [], query: [], notes: [], today: [], tz: [] },
  scratchpad_submit_form: { form: [], tz: [] },
  scratchpad_save_view: { layout: [], options: [] },
  scratchpad_update_view: { new_name: [], query: [], layout: [], options: [] },
  scratchpad_share: { embeds: [], links: [], address: [], tz: [] },
};

const quoted = (names: readonly string[]) => {
  const all = names.map((name) => `\`${name}\``);
  return all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} or ${all.at(-1)}`;
};

/** What a tool's description says of its arguments that can't go together: "" when all can. */
export const apartText = (tool: ToolName) => {
  const said = Object.entries(APART[tool] ?? {}).flatMap(([name, others]) =>
    others.length ? [`\`${name}\` can't go with ${quoted(others)}`] : [],
  );
  return said.length ? ` ${said.join(", and ")}.` : "";
};

/** `false` asks for nothing, so it is as good as left out. */
const given = (value: unknown) => value !== undefined && value !== false;

/** `handlers`, refusing arguments that can't go together before anything is asked of the server. */
export const keptApart = <H extends object>(handlers: H): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([tool, handle]) => [
      tool,
      (args: Record<string, unknown> | undefined, ...rest: unknown[]) => {
        for (const [name, others] of Object.entries(APART[tool as ToolName] ?? {})) {
          const other = others.find((o) => given(args?.[o]));
          if (other && given(args?.[name]))
            return Effect.fail(
              new ApiError({
                status: 400,
                code: "invalidParam",
                message: `\`${name}\` can't go with \`${other}\`: leave one of them out.`,
              }),
            );
        }
        return handle(args, ...rest);
      },
    ]),
  ) as H;
