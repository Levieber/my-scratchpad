import { PageNav } from "@/app/ui/components/rail/page-nav";
import { opensElsewhere } from "@/app/ui/helpers/routes";
import { go } from "@/app/ui/hooks/route.hook";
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
import { type AccountPage, PAGES } from "@/shared/domain/pages";
import { Row } from "@/shared/ui/components/content/row";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * Unified Account & access hub (`/account` and sub-pages): pairs an in-page sub-sidebar on wide
 * screens (wrapping links on phones) with personal auth settings and admin access management.
 */
export function AccountPageView({ active }: { active: AccountPage }) {
  const groups = useAccountNavGroups();
  const { user: me, canReadUsers, canManageInvites } = useSessionUser();
  const rolesQuery = useRoles(canManageInvites && active === "roles");

  const allowed = groups.some((g) => g.items.some((item) => item.page === active));
  const current: AccountPage = allowed ? active : "account";

  return (
    <Page width="wide" header={<PageHeader title={t.accountNav.title} leading={<PageNav />} />}>
      <div className="@container min-w-0">
        <div className="flex min-w-0 flex-col gap-6 @3xl:flex-row @3xl:items-start @3xl:gap-8">
          <nav
            aria-label={t.accountNav.nav}
            className="flex min-w-0 flex-none flex-col gap-4 @3xl:sticky @3xl:top-0 @3xl:w-52"
          >
            {groups.map((group) => (
              <div key={group.id} className="flex flex-col gap-1">
                <span className="px-0 text-label font-semibold uppercase tracking-wide text-muted-foreground @3xl:px-2">
                  {group.label}
                </span>
                <div className="flex flex-row flex-wrap gap-1.5 @3xl:flex-col @3xl:gap-0.5">
                  {group.items.map((item) => {
                    const isCurrent = item.page === current;
                    const link = {
                      href: PAGES[item.page],
                      "aria-current": isCurrent ? ("page" as const) : undefined,
                      onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
                        if (opensElsewhere(event)) return;
                        event.preventDefault();
                        go(item.page);
                      },
                    };
                    return (
                      <Row
                        key={item.page}
                        current={isCurrent}
                        render={<a {...link} />}
                        className={cn(
                          "focus-ring flex min-h-8 items-center gap-2 border border-border bg-card px-2.5 text-sm data-current:border-input data-current:font-semibold @3xl:border-transparent @3xl:bg-transparent @3xl:hover:border-border @3xl:hover:bg-card @3xl:data-current:border-input @3xl:data-current:bg-card",
                        )}
                      >
                        <span
                          aria-hidden
                          className="flex flex-none text-muted-foreground group-data-current/row:text-primary [&_svg]:size-4"
                        >
                          {item.icon}
                        </span>
                        <span className="min-w-0 truncate">{item.label}</span>
                      </Row>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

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
      </div>
    </Page>
  );
}
