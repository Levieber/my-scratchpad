import { useState } from "react";

import { outranks } from "@/shared/scopes";
import type { UserSummary } from "@/shared/users";
import { Badge } from "@/web/components/shell/badge";
import { Button } from "@/web/components/shell/button";
import { Checkbox } from "@/web/components/shell/checkbox";
import { ConfirmDialog } from "@/web/components/shell/confirm-dialog";
import { ListMessage } from "@/web/components/shell/list-message";
import { Loading } from "@/web/components/shell/loading";
import { Notice } from "@/web/components/shell/notice";
import { Page, PageHeader } from "@/web/components/shell/page";
import { PermissionsButton } from "@/web/components/shell/permissions";
import { SectionLabel } from "@/web/components/shell/section-label";
import { InvitesSection } from "@/web/components/users/invites-section";
import { RolesSection } from "@/web/components/users/roles-section";
import { PageNav } from "@/web/components/workspace/page-nav";
import { useOnline } from "@/web/hooks/online.hook";
import { useSessionUser } from "@/web/hooks/session-user.hook";
import { useRemoveUser, useRoles, useUsersDirectory } from "@/web/hooks/users.hook";
import { t } from "@/web/lib/lang";
import { dateTime } from "@/web/lib/listing";

/**
 * Users directory and invite management (`/users`). Gives admins a dedicated place outside
 * Settings to see members, invite strictly lower-ranked roles, revoke unused links, and remove
 * lower-ranked members.
 */
export function UsersPage() {
  const { user: me, canReadUsers, canRemoveUsers, canManageInvites } = useSessionUser();
  const online = useOnline();
  const usersQuery = useUsersDirectory(canReadUsers);
  const rolesQuery = useRoles(canManageInvites);
  const rolesById = new Map((rolesQuery.data ?? []).map((r) => [r.id, r]));
  const { remove, busy: removing, error: removeError, removedName } = useRemoveUser();
  const [target, setTarget] = useState<UserSummary | null>(null);
  const [purge, setPurge] = useState(false);

  return (
    <Page width="list" header={<PageHeader title={t.users.title} leading={<PageNav />} />}>
      <div className="flex flex-col gap-8">
        {canReadUsers && (
          <section aria-labelledby="users-directory-heading" className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <SectionLabel id="users-directory-heading">{t.users.directory}</SectionLabel>
              <p className="text-caption text-muted-foreground">{t.users.directoryDescription}</p>
            </div>
            {removeError && <Notice tone="error">{removeError}</Notice>}
            {removedName && <Notice tone="success">{t.users.removedUser(removedName)}</Notice>}
            {usersQuery.isLoading ? (
              <Loading shape="rows" />
            ) : (usersQuery.data?.length ?? 0) === 0 ? (
              <ListMessage>{t.users.noUsers}</ListMessage>
            ) : (
              <ul className="flex flex-col gap-2">
                {usersQuery.data?.map((member) => {
                  const canRemove =
                    canRemoveUsers &&
                    me !== null &&
                    me.id !== member.id &&
                    outranks(me.role_position, member.role_position);
                  const roleScopes = rolesById.get(member.role_id)?.scopes;
                  return (
                    <li
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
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
                      {canRemove && (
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
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {canManageInvites && <InvitesSection me={me} />}

        {canManageInvites && <RolesSection roles={rolesQuery.data ?? []} />}
      </div>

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
    </Page>
  );
}
