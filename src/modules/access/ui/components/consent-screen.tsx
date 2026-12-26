import { ChevronRightIcon } from "lucide-react";
import { useId, useState } from "react";

import type { Scope } from "@/modules/access/domain/scopes";
import { ConsentWriter } from "@/modules/access/ui/components/consent-writer";
import { LimitField } from "@/modules/access/ui/components/limit-field";
import { groupScopes, PermissionsList } from "@/modules/access/ui/components/permissions";
import { useConsent } from "@/modules/access/ui/hooks/consent.hook";
import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useTitle } from "@/shared/ui/hooks/title.hook";

const hostOf = (uri: string) => {
  const url = new URL(uri);
  return url.host || url.protocol.slice(0, -1);
};

// Requests larger than this collapse behind a summary card so Allow / Deny stay above the fold.
const COMPACT_SCOPE_LIMIT = 4;

function ConsentPermissions({
  clientName,
  scopes,
}: {
  clientName: string;
  scopes: readonly Scope[];
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  if (scopes.length <= COMPACT_SCOPE_LIMIT) {
    return <PermissionsList scopes={scopes} />;
  }
  const groups = groupScopes(scopes);
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        aria-label={
          expanded
            ? t.accountNav.hidePermissions(clientName)
            : t.accountNav.showPermissions(clientName)
        }
        onClick={() => setExpanded((open) => !open)}
        className="focus-ring-inset flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 max-wide:px-3"
      >
        <span className="flex min-w-0 items-center gap-2">
          <ChevronRightIcon
            aria-hidden
            className={cn(
              "size-4 flex-none text-muted-foreground transition-transform",
              expanded && "rotate-90",
            )}
          />
          <span className="text-sm font-semibold">{t.permissions.label}</span>
        </span>
        <Badge variant="outline" className="flex-none">
          {t.settings.appScopes(scopes.length)}
        </Badge>
      </button>
      <div className="flex flex-wrap gap-1.5 px-4 pb-3 max-wide:px-3">
        {groups.map((group) => (
          <Badge key={group.id} variant={group.id === "admin" ? "destructive" : "outline"}>
            {t.permissions.groups[group.id]}
          </Badge>
        ))}
      </div>
      {expanded && (
        <div
          id={panelId}
          className="max-h-72 overflow-y-auto border-t border-border bg-card px-4 py-3.5 max-wide:px-3"
        >
          <PermissionsList scopes={scopes} />
        </div>
      )}
    </div>
  );
}

/**
 * What an app asks when it signs in: who it is, what it may do and who its changes are recorded
 * as, for the person to allow or deny. It is the PWA's own screen, so the person's session is
 * what lets them answer; a request the server won't take is told here and sends nothing to the app.
 */
export function ConsentScreen() {
  const {
    request,
    refusal,
    writer,
    setWriter,
    limitedTo,
    setLimitedTo,
    answer,
    answering,
    sent,
    finished,
  } = useConsent();
  const name = request?.client_name ?? "";
  useTitle(
    !request
      ? t.oauth.invalidTitle
      : finished === "allow"
        ? t.oauth.allowedTitle(name)
        : finished === "deny"
          ? t.oauth.deniedTitle(name)
          : t.oauth.consentTitle(name),
  );
  return (
    <div
      data-slot="pad-consent"
      className="flex h-dvh justify-center overflow-y-auto p-4 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] items-start wide:items-center"
    >
      <main className="flex w-full max-w-lg flex-col gap-5 rounded-lg border border-border bg-card p-6 max-wide:p-4">
        {refusal !== undefined ? (
          <>
            <h1 className="text-xl font-bold text-balance">{t.oauth.invalidTitle}</h1>
            <Notice tone="error">{refusal}</Notice>
            <p className="text-sm text-muted-foreground">{t.oauth.invalidBody}</p>
          </>
        ) : request && finished ? (
          <>
            <h1 className="text-xl font-bold text-balance wrap-break-word">
              {finished === "allow"
                ? t.oauth.allowedTitle(request.client_name)
                : t.oauth.deniedTitle(request.client_name)}
            </h1>
            <Notice tone={finished === "allow" ? "success" : "warning"}>
              {finished === "allow"
                ? t.oauth.allowedBody(request.client_name)
                : t.oauth.deniedBody(request.client_name)}
            </Notice>
          </>
        ) : !request ? (
          <>
            <h1 className="sr-only">{t.oauth.checking}</h1>
            <Loading shape="lines" />
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-balance wrap-break-word">
              {t.oauth.consentTitle(request.client_name)}
            </h1>
            <p className="text-sm text-muted-foreground">{t.oauth.consentIntro}</p>
            <ConsentPermissions clientName={request.client_name} scopes={request.scopes} />
            {limitedTo !== undefined && <LimitField value={limitedTo} onChange={setLimitedTo} />}
            <ConsentWriter request={request} writer={writer} onChange={setWriter} />
            <p className="text-xs text-muted-foreground wrap-break-word">
              {t.oauth.sendsBackTo(hostOf(request.redirect_uri))}
            </p>
            {sent && <Notice tone="working">{t.oauth.sendingBack}</Notice>}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="outline"
                disabled={answering !== undefined && answering !== "deny"}
                pending={answering === "deny"}
                onClick={() => answer("deny")}
              >
                {answering === "deny" ? t.oauth.denying : t.oauth.deny}
              </Button>
              <Button
                disabled={answering !== undefined && answering !== "allow"}
                pending={answering === "allow"}
                onClick={() => answer("allow")}
              >
                {answering === "allow" ? t.oauth.allowing : t.oauth.allow}
              </Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
