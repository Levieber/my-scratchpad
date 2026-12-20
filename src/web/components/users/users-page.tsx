import { Badge } from "@/web/components/shell/badge";
import { ListMessage } from "@/web/components/shell/list-message";
import { Loading } from "@/web/components/shell/loading";
import { Page, PageHeader } from "@/web/components/shell/page";
import { SectionLabel } from "@/web/components/shell/section-label";
import { InvitesSection } from "@/web/components/users/invites-section";
import { PageNav } from "@/web/components/workspace/page-nav";
import { useSessionUser } from "@/web/hooks/session-user.hook";
import { useUsersDirectory } from "@/web/hooks/users.hook";
import { t } from "@/web/lib/lang";
import { dateTime } from "@/web/lib/listing";

/**
 * Users directory and invite management (`/users`). Gives admins a dedicated place outside
 * Settings to see members, invite strictly lower-ranked roles, and revoke unused links.
 */
export function UsersPage() {
  const { user: me, canReadUsers, canManageInvites } = useSessionUser();
  const usersQuery = useUsersDirectory(canReadUsers);

  return (
    <Page width="list" header={<PageHeader title={t.users.title} leading={<PageNav />} />}>
      <div className="flex flex-col gap-8">
        {canReadUsers && (
          <section aria-labelledby="users-directory-heading" className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <SectionLabel id="users-directory-heading">{t.users.directory}</SectionLabel>
              <p className="text-caption text-muted-foreground">{t.users.directoryDescription}</p>
            </div>
            {usersQuery.isLoading ? (
              <Loading shape="rows" />
            ) : (usersQuery.data?.length ?? 0) === 0 ? (
              <ListMessage>{t.users.noUsers}</ListMessage>
            ) : (
              <ul className="flex flex-col gap-2">
                {usersQuery.data?.map((member) => (
                  <li
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <span className="truncate">{member.name}</span>
                        <Badge variant="outline">{member.role_name}</Badge>
                        {me?.id === member.id && <Badge variant="secondary">{t.users.you}</Badge>}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {member.username ? `@${member.username} · ` : ""}
                        {t.users.joined(dateTime(member.created_at))}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {canManageInvites && <InvitesSection me={me} />}
      </div>
    </Page>
  );
}
