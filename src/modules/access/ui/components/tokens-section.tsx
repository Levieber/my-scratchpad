import { CopyIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import type { TokenSummary } from "@/modules/access/domain/schemas";
import { PermissionsButton } from "@/modules/access/ui/components/permissions";
import { TokensCreateForm } from "@/modules/access/ui/components/tokens-create-form";
import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import { useTokens } from "@/modules/access/ui/hooks/tokens.hook";
import { ago, dateTime } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { t } from "@/shared/ui/helpers/lang";

/** The secret of a token just made. It is shown this once, so it takes focus from the form that closes. */
function CreatedTokenCard({
  token,
  copied,
  onCopy,
}: {
  token: string;
  copied: boolean;
  onCopy: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{t.settings.tokenCreatedTitle}</span>
        <span className="text-caption text-muted-foreground">{t.settings.tokenCreatedHint}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          ref={field}
          readOnly
          aria-label={t.settings.tokenCreatedTitle}
          value={token}
          className="min-w-0 flex-1 font-mono"
        />
        <Button variant="outline" onClick={onCopy}>
          <CopyIcon />
          {t.settings.copyToken}
        </Button>
      </div>
      {copied && <Notice tone="success">{t.settings.tokenCopied}</Notice>}
    </div>
  );
}

/**
 * Personal access tokens: the list first, for whoever comes to revoke one, and a button that opens
 * the form to make another.
 */
export function TokensSection() {
  const { user } = useSessionUser();
  const online = useOnline();
  const {
    tokens,
    loading,
    open,
    created,
    copied,
    creating,
    revoking,
    revokedName,
    error,
    clearError,
    create,
    revoke,
    copyToken,
  } = useTokens();
  const [making, setMaking] = useState(false);
  const cancelled = useRef(false);
  const [confirmTarget, setConfirmTarget] = useState<TokenSummary | null>(null);

  if (open || !user) return null;

  return (
    <SettingsSection
      id="tokens"
      title={t.settings.tokens}
      description={t.settings.tokensDescription}
      unavailable={!online && !loading && t.settings.tokensOffline}
    >
      {making ? (
        <TokensCreateForm
          availableScopes={user.scopes}
          disabled={!online}
          creating={creating}
          onCreate={async (input) => {
            if (await create(input)) setMaking(false);
          }}
          onCancel={() => {
            cancelled.current = true;
            clearError();
            setMaking(false);
          }}
        />
      ) : (
        <Button
          // Back from the form, focus is where it was before it.
          ref={(button) => {
            if (button && cancelled.current) button.focus();
            cancelled.current = false;
          }}
          variant="outline"
          className="self-start"
          disabled={!online}
          onClick={() => {
            clearError();
            setMaking(true);
          }}
        >
          <PlusIcon />
          {t.settings.newToken}
        </Button>
      )}

      {error && <Notice tone="error">{error}</Notice>}
      {revokedName && <Notice tone="success">{t.settings.tokenRevoked(revokedName)}</Notice>}

      {created && (
        <CreatedTokenCard
          key={created.id}
          token={created.token}
          copied={copied}
          onCopy={() => void copyToken(created.token)}
        />
      )}

      {loading && <Loading shape="rows" />}
      {!loading && tokens.length === 0 && (
        <p className="text-sm text-muted-foreground">{t.settings.tokensNone}</p>
      )}
      <ul className="flex flex-col gap-2">
        {tokens.map((tok) => (
          <li
            key={tok.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
          >
            <span className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                <span className="min-w-0 wrap-break-word">{tok.name}</span>
                <PermissionsButton
                  name={tok.name}
                  scopes={tok.scopes}
                  label={t.settings.appScopes(tok.scopes.length)}
                />
              </span>
              <span className="text-xs text-muted-foreground wrap-break-word">
                {[
                  tok.limit ? t.limit.only(tok.limit.tag) : undefined,
                  tok.author === "human"
                    ? t.settings.appWritesAsYou
                    : tok.author
                      ? t.settings.appWritesAsApp(tok.author)
                      : undefined,
                  tok.client || undefined,
                  tok.caller || undefined,
                  tok.expires_at
                    ? t.settings.tokenExpires(dateTime(tok.expires_at))
                    : t.settings.tokenNeverExpires,
                  tok.last_used_at ? t.settings.tokenLastUsed(ago(tok.last_used_at)) : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <Button
              variant="outline"
              disabled={!online || (revoking !== null && revoking.id !== tok.id)}
              pending={revoking?.id === tok.id}
              aria-label={t.settings.tokenRevokeNamed(tok.name)}
              onClick={() => setConfirmTarget(tok)}
            >
              {t.settings.tokenRevoke}
            </Button>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={confirmTarget !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmTarget(null);
        }}
        title={confirmTarget ? t.settings.tokenRevokeTitle(confirmTarget.name) : ""}
        description={t.settings.tokenRevokeDescription}
        confirmLabel={t.settings.tokenRevoke}
        destructive
        onConfirm={() => {
          if (confirmTarget) void revoke(confirmTarget);
        }}
      />
    </SettingsSection>
  );
}
