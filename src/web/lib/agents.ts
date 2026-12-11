// What the Agents page shows of the agents' changes, apart from React: which sessions its filters
// keep, what each one touched, and what a change did.
import {
  type ActivityChange,
  type ActivityEntry,
  type ActivitySession,
  isAgent,
  isViewChange,
  sessionsOf,
} from "@/shared/activity";

import { plural } from "./listing";

export type AgentFilter = {
  /** An agent's name, or empty for all. */
  agent: string;
  /** A note's or view's id, or empty for all. */
  target: string;
  /** Whether sessions reviewed whole are listed too. */
  reviewed: boolean;
};

export const unreviewed = (entries: readonly ActivityEntry[]) =>
  entries.filter((e) => e.reviewed_at === null);

/**
 * The sessions a filter keeps. One is grouped from all of its changes before a note's are picked
 * out of it, so a filter never splits it in two.
 */
export const keptSessions = (
  entries: readonly ActivityEntry[],
  { agent, target, reviewed }: AgentFilter,
): ActivitySession[] =>
  sessionsOf(entries).flatMap((s) => {
    if (!isAgent(s.author) || (agent && s.author !== agent)) return [];
    const kept = target ? s.entries.filter((e) => e.target === target) : s.entries;
    if (kept.length === 0 || !(reviewed || unreviewed(kept).length)) return [];
    return [{ ...s, entries: kept }];
  });

const nameOf = (e: ActivityEntry) => e.title && (isViewChange(e) ? `${e.title} (view)` : e.title);

/** The agents to choose between, by name, whoever is chosen included. */
export const agentsIn = (entries: readonly ActivityEntry[], chosen: string) =>
  [
    ...new Set([...entries.map((e) => e.author).filter(isAgent), ...(chosen ? [chosen] : [])]),
  ].toSorted((a, b) => a.localeCompare(b));

/** The notes and views to choose between: those changed, the latest changed first. */
export const targetsIn = (entries: readonly ActivityEntry[]) =>
  [
    ...new Map(entries.flatMap((e) => (isAgent(e.author) ? [[e.target, nameOf(e)] as const] : []))),
  ].flatMap(([id, label]) => (label === null ? [] : [{ id, label: label || "Untitled" }]));

/** How many of what a session touched its line names before it only counts the rest. */
const NAMED = 4;

/** What a session touched, in words: "Plan, Budget and 2 more". */
export function touched(session: ActivitySession): string {
  const all = targetsIn(session.entries).map((t) => t.label);
  const named = all.slice(0, all.length > NAMED ? NAMED - 1 : NAMED);
  const gone = new Set(session.entries.filter((e) => e.title === null).map((e) => e.target)).size;
  const more = all.length - named.length + gone;
  if (named.length === 0) return `${plural(more, "thing", "things")} deleted for good since`;
  if (more > 0) return `${named.join(", ")} and ${more} more`;
  return named.length < 2 ? named.join("") : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
}

/** Whether there is more to a change than its name: its text, its page or its settings. */
export const hasMore = ({ action, detail }: ActivityEntry) =>
  (action === "note.edit" || action === "view.update") && detail !== null;

/** Nothing undoes deleting for good. */
export const canRevert = ({ action }: ActivityEntry) =>
  action !== "note.purge" && action !== "view.purge";

const text = (value: unknown) =>
  value === undefined || value === null || value === ""
    ? "none"
    : typeof value === "string"
      ? value
      : JSON.stringify(value);

/** What a change did to a note's page and a view's settings: each with its value before and after. */
export function fieldsOf({ move, view }: Pick<ActivityChange, "move" | "view">) {
  const fields: Record<string, { from: string; to: string }> = {};
  const add = (name: string, from: unknown, to: unknown) => {
    const was = text(from);
    const is = text(to);
    if (was !== is) fields[name] = { from: was, to: is };
  };
  if (move) {
    const page = (p: typeof move.from) => (p ? (p.title ?? "a page deleted since") : "the top");
    add("page", page(move.from), page(move.to));
  }
  if (view?.to) {
    const { from, to } = view;
    add("name", from.name, to.name);
    add("search", from.query, to.query);
    add("layout", from.layout, to.layout);
    for (const key of new Set([...Object.keys(from.options), ...Object.keys(to.options)]))
      add(key, from.options[key], to.options[key]);
  }
  return fields;
}

/** What a revert came to, in a sentence. */
export const revertSummary = (reverted: number, left: number) =>
  [
    reverted > 0 && `${plural(reverted, "change", "changes")} reverted.`,
    left > 0 && `${plural(left, "change was", "changes were")} left untouched, to undo by hand.`,
  ]
    .filter(Boolean)
    .join(" ");
