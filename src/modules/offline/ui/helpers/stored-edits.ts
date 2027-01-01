// Edits that an earlier version of the app left in this browser.
import { withStoredKind } from "@/modules/notes/domain/reference";
import type { Fields, Pending } from "@/modules/offline/ui/helpers/outbox";

/**
 * Fields as this device stored them. An edit queued before kinds were retired carries a
 * `kind` beside tags read before the migration gave every reference its tag: the kind becomes the
 * tag again, or sending those tags would take it off.
 */
const current = ({ kind, ...rest }: Fields & { kind?: unknown }): Fields => ({
  ...rest,
  tags: withStoredKind(rest.tags, kind),
});

/** An edit as this version reads it, whichever version queued it. */
export function upgraded(p: Pending): Pending {
  if (p.op !== "save") return p;
  const { base } = p;
  return {
    ...p,
    fields: current(p.fields),
    base: base && { ...current(base), updated_at: base.updated_at },
  };
}
