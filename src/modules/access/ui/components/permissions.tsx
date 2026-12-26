// Shared permission listing and picker components reused across Access tokens, Connected apps
// (OAuth), OAuth consent, and the Account & access Roles & Members views.
import { SCOPE_GROUPS, type Scope } from "@/modules/access/domain/scopes";
import { Badge } from "@/shared/ui/components/content/badge";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { t } from "@/shared/ui/helpers/lang";

export const groupScopes = (scopes: readonly Scope[]) => {
  const held = new Set(scopes);
  return SCOPE_GROUPS.map((group) => ({
    id: group.id,
    scopes: group.scopes.filter((s) => held.has(s)),
  })).filter((group) => group.scopes.length > 0);
};

/** Grouped, human-readable list of permissions. */
export function PermissionsList({
  scopes,
  columns = 1,
}: {
  scopes: readonly Scope[];
  columns?: 1 | 2;
}) {
  const groups = groupScopes(scopes);
  if (groups.length === 0) {
    return <p className="text-caption text-muted-foreground">{t.permissions.none}</p>;
  }
  return (
    <div className="@container min-w-0">
      <div className={columns === 2 ? "grid gap-4 @lg:grid-cols-2" : "flex flex-col gap-3"}>
        {groups.map((group) => (
          <div key={group.id} className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t.permissions.groups[group.id]}
            </span>
            <ul className="flex flex-col gap-1 text-sm">
              {group.scopes.map((scope) => (
                <li key={scope} className="flex items-start gap-2">
                  <span aria-hidden className="text-muted-foreground">
                    •
                  </span>
                  <span className="min-w-0 flex-1 wrap-break-word">
                    <span>{t.oauth.scopes[scope] ?? scope}</span>
                    <span className="ml-1.5 font-mono text-xs text-muted-foreground">{scope}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Clickable `N permissions` badge that opens a popover listing every permission grouped by
 * resource. Used on OAuth connected apps, personal access tokens, and member role badges.
 */
export function PermissionsButton({
  label,
  name,
  scopes,
  variant = "secondary",
}: {
  label: string;
  name: string;
  scopes: readonly Scope[];
  variant?: "secondary" | "outline";
}) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={t.permissions.viewNamed(name, scopes.length)}
        className="focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full"
      >
        <Badge variant={variant}>{label}</Badge>
      </PopoverTrigger>
      <PopoverContent
        aria-label={`${t.permissions.label}: ${name}`}
        className="max-h-80 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-3.5"
      >
        <PermissionsList scopes={scopes} />
      </PopoverContent>
    </Popover>
  );
}

/** Grouped checkbox picker capped to the scopes the user is allowed to grant. */
export function PermissionsPicker({
  available,
  selected,
  onChange,
  disabled = false,
}: {
  available: readonly Scope[];
  selected: readonly Scope[];
  onChange: (next: Scope[]) => void;
  disabled?: boolean;
}) {
  const chosen = new Set(selected);
  const groups = groupScopes(available);

  const toggle = (scope: Scope, checked: boolean) => {
    const next = new Set(chosen);
    if (checked) next.add(scope);
    else next.delete(scope);
    onChange([...next]);
  };

  return (
    <div className="@container min-w-0">
      <div className="grid gap-4 @lg:grid-cols-2">
        {groups.map((group) => (
          <fieldset key={group.id} className="flex min-w-0 flex-col gap-1.5">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t.permissions.groups[group.id]}
            </legend>
            {group.scopes.map((scope) => (
              <Checkbox
                key={scope}
                className="size-6 shrink-0"
                fieldClassName="min-w-0"
                labelClassName="min-w-0"
                disabled={disabled}
                value={chosen.has(scope)}
                onValueChange={(checked) => toggle(scope, checked)}
                label={
                  <span className="min-w-0 flex-1 wrap-break-word text-sm font-normal">
                    <span>{t.oauth.scopes[scope] ?? scope}</span>
                    <span className="ml-1.5 font-mono text-xs text-muted-foreground">{scope}</span>
                  </span>
                }
              />
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}
