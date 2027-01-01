import { isApiError, type Note } from "@/app/ui/helpers/api";
import type { Remote } from "@/modules/offline/ui/helpers/new-note";
// Sending a delete: only what the person was deleting goes.
import { contentKey, type Pending } from "@/modules/offline/ui/helpers/outbox";
import { t } from "@/shared/ui/helpers/lang";

/** Deletes the note, or answers it as it is now when that isn't what the person was deleting. */
export async function remove(
  { id, seen }: Extract<Pending, { op: "delete" }>,
  remote: Remote,
): Promise<Note | null> {
  let version = seen?.version;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await remote.delete(id, version);
      return null;
    } catch (e) {
      if (isApiError(e, "noteNotFound")) return null;
      if (!seen || !isApiError(e, "noteChanged")) throw e;
    }
    const now = await remote.get(id).catch((e) => {
      if (isApiError(e, "noteNotFound")) return null;
      throw e;
    });
    // A move, or a save that changed nothing, gives a note another version too.
    if (!now || !seen.texts.includes(contentKey(now))) return now;
    version = now.updated_at;
  }
  throw new Error(t.editor.status.keepsChanging);
}
