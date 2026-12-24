import { Store } from "@/shared/ui/helpers/store";

/** How many actions are waiting on the server right now; `ActionStatus` says so to a screen reader. */
export const working = new Store(0);
