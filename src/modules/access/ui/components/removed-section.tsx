import { useState } from "react";

import type { RemovedUser } from "@/modules/access/domain/schemas";
import { outranks } from "@/modules/access/domain/scopes";
import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import { useRemovedUsers, useRestoreUser } from "@/modules/access/ui/hooks/users.hook";
import { dateTime } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Badge } from "@/shared/ui/components/content/badge";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { Button } from "@/shared/ui/components/controls/button";
import { Notice } from "@/shared/ui/components/messages/notice";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { t } from "@/shared/ui/helpers/lang";

/** The removed accounts that can still be restored; nothing when there are none. */
export function RemovedSection() {
  const { user: me, canRemoveUsers } = useSessionUser();
  const online = useOnline();
  const removed = useRemovedUsers(canRemoveUsers).data ?? [];
  const { restore, busy, error } = useRestoreUser();
  const [target, setTarget] = useState<RemovedUser | null>(null);

  if (removed.length === 0 && !error) return null;
  return (
    <section aria-labelledby="removed-accounts-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <SectionLabel id="removed-accounts-heading">{t.users.removedAccounts}</SectionLabel>
        <p className="text-caption text-muted-foreground">{t.users.removedDescription}</p>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="flex flex-col gap-2">
        {removed.map((account) => (
          <li
            key={account.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                <span className="truncate">{account.name}</span>
                <Badge variant="outline">{account.role_name}</Badge>
              </span>
              <span className="text-xs text-muted-foreground">
                {account.username ? `@${account.username} · ` : ""}
                {t.users.erased(dateTime(account.erased_at))}
              </span>
            </span>
            {me !== null && outranks(me.role_position, account.role_position) && (
              <Button
                variant="outline"
                disabled={!online || busy}
                aria-label={t.users.restoreUserNamed(account.name)}
                onClick={() => setTarget(account)}
              >
                {t.users.restoreUser}
              </Button>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={target ? t.users.restoreUserTitle(target.name) : ""}
        description={t.users.restoreUserDescription}
        confirmLabel={t.users.restoreUser}
        onConfirm={() => {
          if (target) void restore(target.id, target.name);
        }}
      />
    </section>
  );
}
