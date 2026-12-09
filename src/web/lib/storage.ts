// What this browser remembers: the outbox of edits the server doesn't have yet.
import { api } from "@/web/lib/api";
import { Outbox } from "@/web/lib/outbox";
import { Syncer } from "@/web/lib/sync";

// Private mode can refuse storage; the outbox then lasts as long as the tab.
const browserStorage = () => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export const outbox = new Outbox(browserStorage());
export const syncer = new Syncer(outbox, api);
