import { authorNames } from "@/modules/access/domain/author";
// What the Agents page shows of the agents' changes, apart from React: which sessions its filters
// keep, what each one touched, and what a change did.
import {
  type ActivityEntry,
  type ActivitySession,
  isAgent,
  isViewChange,
  sessionsOf,
} from "@/modules/activity/domain/activity";
import { locale, t } from "@/shared/ui/helpers/lang";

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
): ActivitySession[] => {
  const names = authorNames(agent);
  return sessionsOf(entries).flatMap((s) => {
    if (!isAgent(s.author) || (agent && !names.includes(s.author.toLowerCase()))) return [];
    const kept = target ? s.entries.filter((e) => e.target === target) : s.entries;
    if (kept.length === 0 || !(reviewed || unreviewed(kept).length)) return [];
    return [{ ...s, entries: kept }];
  });
};

const nameOf = (e: ActivityEntry) =>
  e.title && (isViewChange(e) ? t.agents.viewName(e.title) : e.title);

/** The agents to choose between, by name, whoever is chosen included. */
export const agentsIn = (entries: readonly ActivityEntry[], chosen: string) =>
  [
    ...new Set([...entries.map((e) => e.author).filter(isAgent), ...(chosen ? [chosen] : [])]),
  ].toSorted((a, b) => a.localeCompare(b, locale));

/** The notes and views to choose between: those changed, the latest changed first. */
export const targetsIn = (entries: readonly ActivityEntry[]) =>
  [
    ...new Map(entries.flatMap((e) => (isAgent(e.author) ? [[e.target, nameOf(e)] as const] : []))),
  ].flatMap(([id, label]) => (label === null ? [] : [{ id, label: label || t.common.untitled }]));

/** How many of what a session touched its line names before it only counts the rest. */
const NAMED = 4;

/** What a session touched, in words: "Plan, Budget and 2 more". */
export function touched(session: ActivitySession): string {
  const all = targetsIn(session.entries).map((x) => x.label);
  const named = all.slice(0, all.length > NAMED ? NAMED - 1 : NAMED);
  const gone = new Set(session.entries.filter((e) => e.title === null).map((e) => e.target)).size;
  const more = all.length - named.length + gone;
  if (named.length === 0) return t.agents.deletedSince(more);
  if (more > 0) return t.agents.andMore(named.join(", "), more);
  return t.agents.list(named);
}

/** Whether there is more to a change than its name: its text, its page or its settings. */
export const hasMore = ({ action, detail }: ActivityEntry) =>
  (action === "note.edit" || action === "view.update") && detail !== null;

/** What a revert came to, in a sentence. */
export const revertSummary = (reverted: number, left: number) =>
  [reverted > 0 && t.agents.reverted(reverted), left > 0 && t.agents.leftUntouched(left)]
    .filter(Boolean)
    .join(" ");
