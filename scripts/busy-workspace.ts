// The one busy workspace that screens and speed are both looked at with: `bun run screenshots:busy`,
// `bun run measure` and `bun run test:quick` fill a server through this, and take the same options.
//
//   --notes=<n>     as many more notes, beside those that tests and pictures find by name
//   --each=<n>      how many shared links, deleted notes, files, tokens, invites… there are
//   --like=<shape>  the added notes are as long, tagged and linked as someone's (`measure --describe`)
import type { ParseArgsConfig } from "node:util";

import { addNotes, NoteShape, PLAIN } from "@scripts/note-shape";
import { EACH, seedBusyAccount, seedBusyRows } from "@test/e2e/busy-account";
import { type Busy, seedBusy } from "@test/e2e/busy-seed";
import type { Api } from "@test/support";
import * as Schema from "effect/Schema";

export type WorkspaceSize = { notes: number; each: number; shape: NoteShape };

export const SIZE_OPTIONS = {
  notes: { type: "string" },
  each: { type: "string" },
  like: { type: "string" },
} as const satisfies ParseArgsConfig["options"];

export const SIZE_USAGE = "[--notes=<n>] [--each=<n>] [--like=<shape>]";

/** The size the options ask for, with `notes` more notes when they don't say; null when one isn't a count. */
export function sizeOf(
  values: { [option in keyof typeof SIZE_OPTIONS]?: string | undefined },
  notes = 0,
): WorkspaceSize | null {
  const shape =
    values.like === undefined
      ? undefined
      : Schema.decodeUnknownSync(Schema.fromJsonString(NoteShape))(values.like);
  const size = {
    notes: Number(values.notes ?? shape?.notes ?? notes),
    each: Number(values.each ?? EACH),
    shape: shape ?? PLAIN,
  };
  const counts = [size.notes, size.each];
  // An empty value would read as 0.
  const said = values.notes !== "" && values.each !== "";
  return said && counts.every((count) => Number.isSafeInteger(count) && count >= 0) ? size : null;
}

/**
 * Fills the account `api` speaks as. The notes with a name come last, so that they are the latest
 * whatever the size. With `owner`, the address of a server that has a bucket and where `api` is the
 * owner, what only an owner keeps too: members, devices, apps and the rest.
 */
export async function fillWorkspace(
  api: Api,
  { notes, each, shape }: WorkspaceSize,
  owner?: URL,
): Promise<Busy> {
  await addNotes(api, notes, shape);
  await seedBusyRows(api, each);
  if (owner) await seedBusyAccount(api, owner, each);
  return seedBusy(api);
}
