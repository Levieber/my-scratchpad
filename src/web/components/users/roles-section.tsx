import type { RoleSummary } from "@/shared/users";
import { Badge } from "@/web/components/shell/badge";
import { PermissionsList } from "@/web/components/shell/permissions";
import { SectionLabel } from "@/web/components/shell/section-label";
import { t } from "@/web/lib/lang";

/** Lists every role on the instance with its rank position and exact permissions. */
export function RolesSection({ roles }: { roles: readonly RoleSummary[] }) {
  if (roles.length === 0) return null;
  return (
    <section aria-labelledby="users-roles-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <SectionLabel id="users-roles-heading">{t.users.roles}</SectionLabel>
        <p className="text-caption text-muted-foreground">{t.users.rolesDescription}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {roles.map((role) => (
          <li
            key={role.id}
            className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{role.name}</span>
              <Badge variant="secondary">{t.users.roleRank(role.position)}</Badge>
              <Badge variant="outline">{t.settings.appScopes(role.scopes.length)}</Badge>
            </div>
            <PermissionsList scopes={role.scopes} columns={2} />
          </li>
        ))}
      </ul>
    </section>
  );
}
