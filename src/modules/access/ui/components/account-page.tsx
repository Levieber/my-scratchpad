import { PageNav } from "@/app/ui/components/rail/page-nav";
import { AccountLinks, AccountMenu } from "@/modules/access/ui/components/account-links";
import { useAccountNavGroups } from "@/modules/access/ui/components/account-nav";
import { AccountSection } from "@/modules/access/ui/components/account-section";
import { AppsSection } from "@/modules/access/ui/components/apps-section";
import { DevicesSection } from "@/modules/access/ui/components/devices-section";
import { InvitesSection } from "@/modules/access/ui/components/invites-section";
import { MembersSection } from "@/modules/access/ui/components/members-section";
import { PasswordSection } from "@/modules/access/ui/components/password-section";
import { RedirectsSection } from "@/modules/access/ui/components/redirects-section";
import { RemovedSection } from "@/modules/access/ui/components/removed-section";
import { RolesSection } from "@/modules/access/ui/components/roles-section";
import { TokensSection } from "@/modules/access/ui/components/tokens-section";
import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import { useRoles } from "@/modules/access/ui/hooks/users.hook";
import { BackupsSection } from "@/modules/data/ui/components/backups-section";
import { DataSection } from "@/modules/data/ui/components/data-section";
import { FilesSection } from "@/modules/files/ui/components/files-section";
import type { AccountPage } from "@/shared/domain/pages";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import { t } from "@/shared/ui/helpers/lang";

/**
 * Unified Account & access hub (`/account` and sub-pages): personal auth settings and admin access
 * management, with their links beside them, or in a menu above where the rail leaves too little room.
 */
export function AccountPageView({ active }: { active: AccountPage }) {
  const groups = useAccountNavGroups();
  const { user: me, canReadUsers, canManageInvites } = useSessionUser();
  const rolesQuery = useRoles(canManageInvites && active === "roles");

  const allowed = groups.some((g) => g.items.some((item) => item.page === active));
  const current: AccountPage = allowed ? active : "account";

  return (
    <Page
      width="wide"
      header={<PageHeader title={t.accountNav.title} leading={<PageNav />} />}
      className="@container"
    >
      <div className="flex min-w-0 flex-col gap-6 @3xl:flex-row @3xl:items-start @3xl:gap-8">
        <AccountMenu groups={groups} current={current} className="@3xl:hidden" />
        <AccountLinks
          groups={groups}
          current={current}
          className="flex-none @max-3xl:hidden @3xl:sticky @3xl:top-0 @3xl:w-52"
        />

        <div className="flex w-full min-w-0 max-w-3xl flex-col gap-6 @3xl:flex-1">
          {current === "account" && (
            <>
              <AccountSection />
              <PasswordSection />
            </>
          )}
          {current === "devices" && <DevicesSection />}
          {current === "apps" && (
            <>
              <AppsSection />
              <RedirectsSection />
            </>
          )}
          {current === "tokens" && <TokensSection />}
          {current === "files" && <FilesSection />}
          {current === "backups" && (
            <>
              <DataSection />
              <BackupsSection />
            </>
          )}
          {current === "members" && canReadUsers && (
            <>
              <MembersSection />
              <RemovedSection />
            </>
          )}
          {current === "invites" && canManageInvites && <InvitesSection me={me} />}
          {current === "roles" && canManageInvites && (
            <RolesSection roles={rolesQuery.data ?? []} />
          )}
        </div>
      </div>
    </Page>
  );
}
