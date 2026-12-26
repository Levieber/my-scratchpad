import { api } from "@/app/ui/helpers/api";
import { pageAccount, startedOver } from "@/modules/access/ui/helpers/session-gate";
import { Outbox, type Pending } from "@/modules/offline/ui/helpers/outbox";
import { adoptLeft, holdList, listKey } from "@/modules/offline/ui/helpers/outbox-lists";
import { Syncer } from "@/modules/offline/ui/helpers/sync";
// What this browser remembers: the outbox of edits the server doesn't have yet.
import { newId } from "@/shared/domain/ids";

// Private mode can refuse storage; the outbox then lasts as long as the tab.
const browserStorage = () => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

const storage = browserStorage();
const tab = newId();
// Only a page served over https, or from this machine, has them.
const locks = (navigator as Partial<Navigator>).locks;
holdList(locks, tab);

export const outbox = new Outbox(storage, listKey(undefined, tab));
export const syncer = new Syncer(outbox, api);

/** Takes over what this account's closed tabs left, as `adoptLeft` does. */
export async function adoptEdits(
  busy: (edit: Pending) => boolean,
  taken: (edits: readonly Pending[]) => void,
) {
  if (startedOver()) return;
  const account = pageAccount();
  outbox.keepAt(listKey(account, tab));
  // What can't be taken over now stays stored, for a later call.
  if (storage)
    await adoptLeft(outbox, storage, locks, { account, tab, busy, taken }).catch(() => {});
}
