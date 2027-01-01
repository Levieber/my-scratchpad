import type { Pending } from "@/modules/offline/ui/helpers/outbox";

/**
 * The ids of what waits, in the order to send it: as it was queued, but a page made here, or
 * back from the trash, before the notes to go under it, which would lose their place.
 */
export function pagesFirst(waiting: readonly Pending[]): string[] {
  const left = new Map(waiting.map((p) => [p.id, p]));
  const order: string[] = [];
  const add = (p: Pending) => {
    if (!left.delete(p.id)) return;
    const page = p.op === "save" && p.fields.parent_id ? left.get(p.fields.parent_id) : undefined;
    if (page?.op === "save" && (!page.base || page.back)) add(page);
    order.push(p.id);
  };
  waiting.forEach(add);
  return order;
}
