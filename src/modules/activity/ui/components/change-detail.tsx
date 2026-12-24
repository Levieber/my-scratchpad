import { memo } from "react";

import type { ActivityChange, ActivityEntry } from "@/app/ui/helpers/api";
import { fieldsOf } from "@/modules/activity/domain/activity";
import { hasMore } from "@/modules/activity/ui/helpers/agents";
import { useChange } from "@/modules/activity/ui/hooks/agents.hook";
import { FieldChanges, HistoryDiff } from "@/modules/editor/ui/components/history-diff";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { dictionary, t } from "@/shared/ui/helpers/lang";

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
    return isError ? (
      <ListMessage className="p-0">{t.agents.changeFailed}</ListMessage>
    ) : (
      <Loading shape="lines" />
    );
  return <ChangeParts change={data} name={name} />;
});
