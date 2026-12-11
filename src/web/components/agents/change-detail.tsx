import { memo } from "react";

import { fieldsOf } from "@/shared/activity";
import { FieldChanges, HistoryDiff } from "@/web/components/editor/history-diff";
import { ListMessage } from "@/web/components/shell/list-message";
import { useChange } from "@/web/hooks/agents.hook";
import { hasMore } from "@/web/lib/agents";
import type { ActivityChange, ActivityEntry } from "@/web/lib/api";

/** What a change did: the page a note was moved from, a view's settings, and the text's diff. */
export function ChangeParts({
  change,
  name,
}: {
  change: Pick<ActivityChange, "diff" | "move" | "view">;
  name: string;
}) {
  const fields = fieldsOf(change);
  const { diff } = change;
  return (
    <>
      <FieldChanges changes={fields} />
      {diff && <HistoryDiff diff={diff} label={`Changes to the text: ${name}`} />}
      {!diff && Object.keys(fields).length === 0 && (
        <ListMessage className="p-0">What it changed is no longer known.</ListMessage>
      )}
    </>
  );
}

/**
 * The same, read as a session opens; nothing for a change whose name says it all. A long diff is
 * only drawn again for another change, not each time the page reads the log.
 */
export const ChangeDetail = memo(function ChangeDetail({
  entry,
  name,
}: {
  entry: ActivityEntry;
  name: string;
}) {
  const { data, isError } = useChange(entry, hasMore(entry));
  if (!hasMore(entry)) return null;
  if (!data)
    return (
      <ListMessage className="p-0">
        {isError ? "What it changed couldn't be read." : "Loading…"}
      </ListMessage>
    );
  return <ChangeParts change={data} name={name} />;
});
