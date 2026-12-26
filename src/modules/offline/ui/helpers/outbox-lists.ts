// Where each tab keeps its outbox: a list of its own in localStorage, named by the account and the
// tab. Tabs sharing one would write over each other's edits, and accounts sharing one would send
// each other's. What a closed tab left unsent is taken over by the next tab of its account.
import type { Outbox, Pending } from "@/modules/offline/ui/helpers/outbox";

/** A list nobody's name is on: kept before lists had names, or before the page knew its account. */
const UNNAMED = "?";
const PREFIX = "pad-outbox";

export const listKey = (account: string | undefined, tab: string) =>
  `${PREFIX}:${account ?? UNNAMED}:${tab}`;

/** The account and tab of a stored list; undefined for a key that is something else's. */
function ownerOf(key: string) {
  if (key === PREFIX) return { account: UNNAMED, tab: "" };
  const [prefix, account, tab] = key.split(":");
  return prefix === PREFIX && account && tab ? { account, tab } : undefined;
}

type Lists = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
type Locks = Pick<LockManager, "request">;

const lockOf = (tab: string) => `${PREFIX}:${tab}`;

/** Says `tab` is open for as long as it is: the browser lets go of the lock when it closes. */
export const holdList = (locks: Locks | undefined, tab: string) =>
  void locks?.request(lockOf(tab), () => new Promise(() => {}));

/**
 * Moves into `outbox` what closed tabs of `account` left unsent, and what no account's name is on.
 * An edit to a note that has one waiting here already, or that is `busy`, stays for a later call.
 * `taken` is given the others in the same step, so the open note's form shows its edit before
 * anything typed there can replace it. Without locks (a page served over plain http) an open
 * tab can't be told from a closed one: an edit may then be sent twice, never lost.
 */
export async function adoptLeft(
  outbox: Outbox,
  storage: Lists,
  locks: Locks | undefined,
  {
    account,
    tab,
    busy,
    taken,
  }: {
    account: string | undefined;
    tab: string;
    busy: (edit: Pending) => boolean;
    taken: (edits: readonly Pending[]) => void;
  },
) {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? "");
  for (const key of keys) {
    const owner = ownerOf(key);
    if (!owner || owner.tab === tab) continue;
    if (owner.account !== UNNAMED && owner.account !== account) continue;
    const take = () => {
      let left: Pending[];
      try {
        left = JSON.parse(storage.getItem(key) ?? "[]") as Pending[];
      } catch {
        return;
      }
      const before = outbox.all();
      const kept = outbox.adopt(left, busy);
      taken(outbox.all().filter((p) => !before.includes(p)));
      if (!kept.length) storage.removeItem(key);
      else if (kept.length < left.length) storage.setItem(key, JSON.stringify(kept));
    };
    if (locks)
      await locks.request(lockOf(owner.tab), { ifAvailable: true }, (lock) => {
        if (lock) take();
      });
    else take();
  }
}
