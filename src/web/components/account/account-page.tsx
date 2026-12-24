import { type AccountPage, PAGES } from "@/shared/domain/pages";
import { useAccountNavGroups } from "@/web/components/account/account-nav";
import { AccountSection } from "@/web/components/settings/account-section";
import { AppsSection } from "@/web/components/settings/apps-section";
import { BackupsSection } from "@/web/components/settings/backups-section";
import { DataSection } from "@/web/components/settings/data-section";
import { DevicesSection } from "@/web/components/settings/devices-section";
import { PasswordSection } from "@/web/components/settings/password-section";
import { RedirectsSection } from "@/web/components/settings/redirects-section";
import { TokensSection } from "@/web/components/settings/tokens-section";
import { Page, PageHeader } from "@/web/components/shell/page";
import { Row } from "@/web/components/shell/row";
import { InvitesSection } from "@/web/components/users/invites-section";
import { MembersSection } from "@/web/components/users/members-section";
import { RolesSection } from "@/web/components/users/roles-section";
import { PageNav } from "@/web/components/workspace/page-nav";
import { go } from "@/web/hooks/route.hook";
import { useSessionUser } from "@/web/hooks/session-user.hook";
import { useRoles } from "@/web/hooks/users.hook";
import { t } from "@/web/lib/lang";
import { opensElsewhere } from "@/web/lib/routes";
import { cn } from "@/web/lib/utils";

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
      <div className="flex min-w-0 flex-col gap-6 wide:flex-row wide:items-start wide:gap-8">
        <nav
          aria-label={t.accountNav.nav}
          className="flex min-w-0 flex-none flex-col gap-4 wide:sticky wide:top-0 wide:w-52"
        >
          {groups.map((group) => (
            <div key={group.id} className="flex flex-col gap-1">
              <span className="px-2 text-label font-semibold uppercase tracking-wide text-muted-foreground max-wide:px-0">
                {group.label}
              </span>
              <div className="flex flex-col gap-0.5 max-wide:flex-row max-wide:flex-wrap max-wide:gap-1.5">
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
                        "focus-ring flex min-h-8 items-center gap-2 px-2.5 text-sm data-current:font-semibold max-wide:min-h-8 max-wide:border max-wide:border-border max-wide:bg-card max-wide:data-current:border-input",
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

        <div className="flex min-w-0 max-w-3xl flex-1 flex-col gap-6">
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
          {current === "backups" && (
            <>
              <DataSection />
              <BackupsSection />
            </>
          )}
          {current === "members" && canReadUsers && <MembersSection />}
          {current === "invites" && canManageInvites && <InvitesSection me={me} />}
          {current === "roles" && canManageInvites && (
            <RolesSection roles={rolesQuery.data ?? []} />
          )}
        </div>
      </div>
    </Page>
  );
}
