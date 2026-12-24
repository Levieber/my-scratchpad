// What this browser remembers: the outbox of edits the server doesn't have yet.
import { newId } from "@/shared/domain/ids";
import { api } from "@/web/lib/api";
import { Outbox } from "@/web/lib/outbox";
import { adoptLeft, holdList, listKey } from "@/web/lib/outbox-lists";
import { pageAccount, startedOver } from "@/web/lib/session-gate";
import { Syncer } from "@/web/lib/sync";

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

/** Takes over what this account's closed tabs left, except an edit to the note `busy` names. */
export async function adoptEdits(busy: () => string | null) {
  if (startedOver()) return;
  const account = pageAccount();
  outbox.keepAt(listKey(account, tab));
  // What can't be taken over now stays stored, for a later call.
  if (storage) await adoptLeft(outbox, storage, locks, { account, tab, busy }).catch(() => {});
}
