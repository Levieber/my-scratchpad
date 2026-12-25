import { useState } from "react";

import { outranks } from "@/modules/access/domain/scopes";
import type { UserSummary } from "@/modules/access/domain/users";
import { CreatedLink } from "@/modules/access/ui/components/created-link";
import { PermissionsButton } from "@/modules/access/ui/components/permissions";
import { ResetsSection } from "@/modules/access/ui/components/resets-section";
import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import {
  useCreateReset,
  useRemoveUser,
  useRoles,
  useUsersDirectory,
} from "@/modules/access/ui/hooks/users.hook";
import { dateTime } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Badge } from "@/shared/ui/components/content/badge";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { Button } from "@/shared/ui/components/controls/button";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { t } from "@/shared/ui/helpers/lang";

/** Instance member directory with role permissions popover and removal for lower-ranked users. */
export function MembersSection() {
  const {
    user: me,
    canReadUsers,
    canRemoveUsers,
    canResetPasswords,
    canManageInvites,
  } = useSessionUser();
  const online = useOnline();
  const usersQuery = useUsersDirectory(canReadUsers);
  const rolesQuery = useRoles(canManageInvites);
  const rolesById = new Map((rolesQuery.data ?? []).map((r) => [r.id, r]));
  const { remove, busy: removing, error: removeError } = useRemoveUser();
  const { create, created, forget, busy: resetting, error: resetError } = useCreateReset();
  const [target, setTarget] = useState<UserSummary | null>(null);
  const [purge, setPurge] = useState(false);

  return (
    <>
      <section aria-labelledby="users-directory-heading" className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <SectionLabel id="users-directory-heading">{t.users.directory}</SectionLabel>
          <p className="text-caption text-muted-foreground">{t.users.directoryDescription}</p>
        </div>
        {removeError && <Notice tone="error">{removeError}</Notice>}
        {resetError && <Notice tone="error">{resetError}</Notice>}
        {created && (
          <CreatedLink
            key={created.reset.token}
            title={t.users.resetCreatedTitle(created.name)}
            hint={t.users.resetCreatedHint(dateTime(created.reset.expires_at))}
            url={created.reset.url}
            copiedNotice={t.users.resetCopied}
          />
        )}
        {usersQuery.isLoading ? (
          <Loading shape="rows" />
        ) : (usersQuery.data?.length ?? 0) === 0 ? (
          <ListMessage>{t.users.noUsers}</ListMessage>
        ) : (
          <ul className="flex flex-col gap-2">
            {usersQuery.data?.map((member) => {
              const ranksBelow = me !== null && outranks(me.role_position, member.role_position);
              const roleScopes = rolesById.get(member.role_id)?.scopes;
              return (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
                >
                  <span className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      <span className="truncate">{member.name}</span>
                      {roleScopes ? (
                        <PermissionsButton
                          name={`${member.name} (${member.role_name})`}
                          scopes={roleScopes}
                          label={member.role_name}
                          variant="outline"
                        />
                      ) : (
                        <Badge variant="outline">{member.role_name}</Badge>
                      )}
                      {me?.id === member.id && <Badge variant="secondary">{t.users.you}</Badge>}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {member.username ? `@${member.username} · ` : ""}
                      {t.users.joined(dateTime(member.created_at))}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-2 empty:hidden">
                    {ranksBelow && canResetPasswords && member.username && (
                      <Button
                        variant="outline"
                        disabled={!online || resetting}
                        aria-label={t.users.resetPasswordNamed(member.name)}
                        onClick={() => void create(member.id, member.name)}
                      >
                        {t.users.resetPassword}
                      </Button>
                    )}
                    {ranksBelow && canRemoveUsers && (
                      <Button
                        variant="outline"
                        disabled={!online || removing}
                        aria-label={t.users.removeUserNamed(member.name)}
                        onClick={() => {
                          setPurge(false);
                          setTarget(member);
                        }}
                      >
                        {t.users.removeUser}
                      </Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <ConfirmDialog
          open={target !== null}
          onOpenChange={(open) => {
            if (!open) setTarget(null);
          }}
          title={target ? t.users.removeUserTitle(target.name) : ""}
          description={t.users.removeUserDescription}
          confirmLabel={t.users.removeUser}
          destructive
          onConfirm={() => {
            if (target) void remove(target.id, target.name, purge);
          }}
        >
          <Checkbox
            className="size-6 shrink-0"
            value={purge}
            onValueChange={setPurge}
            label={t.users.removePurgeLabel}
          />
        </ConfirmDialog>
      </section>
      <ResetsSection onRevoked={forget} />
    </>
  );
}
