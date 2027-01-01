// Giving the server a note made here: under the id it was made with, unless another note has it.
import { isApiError, isRefusal, type Note, type NoteInput } from "@/app/ui/helpers/api";
import { contentKey, type Fields, type Pending } from "@/modules/offline/ui/helpers/outbox";

/** The subset of `api` that syncing uses; tests pass a fake. */
export type Remote = {
  create(input: NoteInput): Promise<Note>;
  update(id: string, patch: NoteInput, ifMatch?: string): Promise<Note>;
  get(id: string): Promise<Note>;
  delete(id: string, ifMatch?: string): Promise<void>;
  restore(id: string): Promise<Note>;
};

/** A create; under a deleted or forbidden page, at the top rather than not at all. */
export async function create(remote: Remote, input: NoteInput) {
  try {
    return await remote.create(input);
  } catch (e) {
    const inaccessibleParent =
      isApiError(e, "invalidParent") ||
      (Boolean(input.parent_id) && isRefusal(e) && e.status === 403);
    if (!inaccessibleParent) throw e;
    const { parent_id: _, ...top } = input;
    return remote.create(top);
  }
}

/** The note again under an id of its own, when the one it has can't be used. */
export async function copy(remote: Remote, fields: Fields, makeId: () => string) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await create(remote, { id: makeId(), ...fields });
    } catch (e) {
      if (attempt === 3 || !isApiError(e, "noteExists")) throw e;
    }
  }
}

/**
 * The note an unanswered create of `entry` made, when `id` holds what one of them sent. Any other
 * is a different note, even one that was ours and has been changed since: writing over it, or
 * deleting it, could lose what someone else wrote.
 */
export async function madeBefore({ id, tried }: Pending, remote: Remote) {
  if (!tried?.length) return null;
  try {
    const held = await remote.get(id);
    return tried.includes(contentKey(held)) ? held : null;
  } catch (e) {
    if (isApiError(e, "noteNotFound")) return null;
    throw e;
  }
}

/** The note back from the trash; null when it isn't there, or isn't ours to take out. */
export async function restore(id: string, remote: Remote) {
  try {
    return await remote.restore(id);
  } catch (e) {
    if (isRefusal(e) && (e.status === 404 || e.status === 403)) return null;
    throw e;
  }
}
