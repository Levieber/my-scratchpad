import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import type { RoleSummary } from "@/modules/access/domain/users";
import { PermissionsList } from "@/modules/access/ui/components/permissions";
import { Badge } from "@/shared/ui/components/content/badge";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * Lists every role on the instance with its rank position and scope count. Permissions stay
 * collapsed by default so the screen stays scannable; click a role to expand its full list.
 */
export function RolesSection({ roles }: { roles: readonly RoleSummary[] }) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());

  if (roles.length === 0) return null;

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section aria-labelledby="users-roles-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <SectionLabel id="users-roles-heading">{t.users.roles}</SectionLabel>
        <p className="text-caption text-muted-foreground">{t.users.rolesDescription}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {roles.map((role) => {
          const isOpen = expanded.has(role.id);
          const panelId = `role-scopes-${role.id}`;
          return (
            <li key={role.id} className="overflow-hidden rounded-lg border border-border bg-card">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                aria-label={
                  isOpen
                    ? t.accountNav.hidePermissions(role.name)
                    : t.accountNav.showPermissions(role.name)
                }
                onClick={() => toggle(role.id)}
                className="focus-ring-inset flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 max-wide:px-3"
              >
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <ChevronRightIcon
                    aria-hidden
                    className={cn(
                      "size-4 flex-none text-muted-foreground transition-transform",
                      isOpen && "rotate-90",
                    )}
                  />
                  <span className="text-sm font-semibold">{role.name}</span>
                  <Badge variant="secondary">{t.users.roleRank(role.position)}</Badge>
                </span>
                <Badge variant="outline" className="flex-none">
                  {t.settings.appScopes(role.scopes.length)}
                </Badge>
              </button>
              {isOpen && (
                <div id={panelId} className="border-t border-border px-4 py-3.5 max-wide:px-3">
                  <PermissionsList scopes={role.scopes} columns={2} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
