// Which arguments of a tool can't go together. What the tool's description says of it and the
// refusal both come from here, so an agent is never refused for what it wasn't told.
import * as Effect from "effect/Effect";

import { ApiError } from "@/client/client";
import {
  type Apart,
  apartSaid,
  clashIn,
  type Needed,
  neededSaid,
  noneOf,
} from "@/shared/domain/apart";

import type { ToolName } from "./answers";

/**
 * Each tool with two or more arguments that may be left out. `model` goes with anything (tools.ts
 * adds it).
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
    id: [],
    link: ["id"],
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

/** The arguments of a tool of which one has to be given, though each may be left out. */
export const NEEDED: Partial<Record<ToolName, Needed>> = { scratchpad_get: ["id", "link"] };

const quoted = (name: string) => `\`${name}\``;

/** What a tool's description says of which arguments it needs and which can't go together. */
export const apartText = (tool: ToolName) => {
  const said = [neededSaid(NEEDED[tool] ?? [], quoted), apartSaid(APART[tool] ?? {}, quoted)]
    .filter(Boolean)
    .join(" ");
  return said && ` ${said}`;
};

/** The code of a call whose arguments don't fit the tool, one it needs left out included. */
export const INVALID = "invalidArguments";

const refused = (code: string, message: string) =>
  Effect.fail(new ApiError({ status: 400, code, message }));

/** `handlers`, refusing arguments that can't go together, or lack a needed one, before anything is asked of the server. */
export const keptApart = <H extends object>(handlers: H): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([tool, handle]) => [
      tool,
      (args: Record<string, unknown> | undefined, ...rest: unknown[]) => {
        // `false` asks for nothing, so it is as good as left out.
        const isGiven = (name: string) => args?.[name] !== undefined && args[name] !== false;
        const clash = clashIn(APART[tool as ToolName] ?? {}, isGiven);
        if (clash) {
          const [name, other] = clash.map(quoted);
          return refused("invalidParam", `${name} can't go with ${other}: leave one of them out.`);
        }
        const needed = NEEDED[tool as ToolName] ?? [];
        if (noneOf(needed, isGiven)) return refused(INVALID, neededSaid(needed, quoted));
        return handle(args, ...rest);
      },
    ]),
  ) as H;
