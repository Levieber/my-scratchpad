import type { Fields } from "@/modules/offline/ui/helpers/outbox";
import { mergeTags } from "@/modules/properties/domain/tags";
// 3-way merging of a note's editable fields (title, body, tags, parent) during offline sync.
import { merge3 } from "@/shared/diff/merge";

export type TitleConflict = { title: string; author?: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Field by field, the side that changed wins; tags merge as a 3-way set/property diff and body line by line. */
export function mergeFields(
  base: Fields,
  mine: Fields,
  theirs: Fields & { author?: string },
): { fields: Fields; conflict: boolean; titleConflict: TitleConflict | null } {
  const mineChangedTitle = mine.title !== base.title;
  const theirsChangedTitle = theirs.title !== base.title;
  const title = mineChangedTitle ? mine.title : theirs.title;
  const theirAuthor = theirs.author && theirs.author !== "human" ? theirs.author : undefined;
  const titleConflict: TitleConflict | null =
    mineChangedTitle && theirsChangedTitle && mine.title !== theirs.title
      ? { title: theirs.title, ...(theirAuthor && { author: theirAuthor }) }
      : null;
  const body = merge3(base.body, mine.body, theirs.body, theirAuthor ? { theirAuthor } : undefined);
  const parent_id = same(mine.parent_id, base.parent_id) ? theirs.parent_id : mine.parent_id;
  return {
    fields: {
      title,
      body: body.text,
      tags: mergeTags(base.tags, mine.tags, theirs.tags),
      ...(parent_id !== undefined && { parent_id }),
    },
    conflict: body.conflict,
    titleConflict,
  };
}
