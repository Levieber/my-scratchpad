import { memo } from "react";

import { fieldsOf } from "@/shared/activity";
import { FieldChanges, HistoryDiff } from "@/web/components/editor/history-diff";
import { ListMessage } from "@/web/components/shell/list-message";
import { useChange } from "@/web/hooks/agents.hook";
import { hasMore } from "@/web/lib/agents";
import type { ActivityChange, ActivityEntry } from "@/web/lib/api";
import { dictionary, t } from "@/web/lib/lang";

/** What a change did: the page a note was moved from, a view's settings, and the text's diff. */
export function ChangeParts({
  change,
  name,
}: {
  change: Pick<ActivityChange, "diff" | "move" | "view">;
  name: string;
}) {
  const fields = fieldsOf(change, dictionary.activity);
  const { diff } = change;
  return (
    <>
      <FieldChanges changes={fields} />
      {diff && <HistoryDiff diff={diff} label={t.agents.textChanges(name)} />}
      {!diff && Object.keys(fields).length === 0 && (
        <ListMessage className="p-0">{t.agents.changeUnknown}</ListMessage>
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
        {isError ? t.agents.changeFailed : t.common.loading}
      </ListMessage>
    );
  return <ChangeParts change={data} name={name} />;
});
