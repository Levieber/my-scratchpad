// A note's role (a Space, a page of records, a template) is a `kind:<role>` property, so an ordinary tag
// a person already uses never changes what the app shows. One list, so every client and the
// properties drawer agree on the roles.
import type { PropertyUse } from "@/modules/properties/domain/properties";

/** The property whose value names a note's role. */
export const KIND = "kind";

/** The roles a note can have, in the order suggested. */
export const ROLES = ["space", "records", "template"] as const;

export type Role = (typeof ROLES)[number];

/** The tag that gives a note `role`. */
export const roleTag = (role: Role) => `${KIND}:${role}`;

/** Whether `tags` give a note `role` (tags are stored lower case; a stray capital still counts). */
export const hasRole = (tags: readonly string[], role: Role) =>
  tags.some((t) => t.toLowerCase() === roleTag(role));

/** `tags` with `role` on or off, every other tag kept as it was. */
export const withRole = (tags: readonly string[], role: Role, on: boolean) => [
  ...tags.filter((t) => t.toLowerCase() !== roleTag(role)),
  ...(on ? [roleTag(role)] : []),
];

/** The properties in use with `kind` always among them, its roles suggested first as values. */
export function withRoles(known: readonly PropertyUse[]): PropertyUse[] {
  const own = known.find((p) => p.name === KIND);
  const roles = ROLES.map((role) => ({
    value: role,
    count: own?.values.find((v) => v.value === role)?.count ?? 0,
  }));
  const rest = (own?.values ?? []).filter((v) => !ROLES.some((role) => role === v.value));
  const merged: PropertyUse = {
    name: KIND,
    types: own?.types ?? ["text"],
    notes: own?.notes ?? 0,
    values: [...roles, ...rest],
  };
  return [...known.filter((p) => p.name !== KIND), merged];
}
