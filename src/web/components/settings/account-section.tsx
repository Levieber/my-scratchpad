import { type SubmitEvent, useId, useState } from "react";

import { SettingsSection } from "@/web/components/settings/settings-section";
import { Button } from "@/web/components/shell/button";
import { Checkbox } from "@/web/components/shell/checkbox";
import { ConfirmDialog } from "@/web/components/shell/confirm-dialog";
import { FormField } from "@/web/components/shell/form-field";
import { Notice } from "@/web/components/shell/notice";
import { Input } from "@/web/components/shell/text-input";
import { useOnline } from "@/web/hooks/online.hook";
import { useSessionUser } from "@/web/hooks/session-user.hook";
import { useExport } from "@/web/hooks/transfer.hook";
import { useLeaveAccount } from "@/web/hooks/users.hook";
import { t } from "@/web/lib/lang";

/**
 * Self-exit section in Settings: offers a full export download first, an optional immediate purge
 * toggle (skipping the 30-day recovery window), and a confirmation dialog before deleting.
 */
export function AccountSection() {
  const { user } = useSessionUser();
  const online = useOnline();
  const { exporting, exportNotes } = useExport();
  const { leave, busy, error, clear } = useLeaveAccount();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [purge, setPurge] = useState(false);
  const [password, setPassword] = useState("");
  const form = useId();

  if (!user) return null;

  const confirmLeave = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (await leave(password, purge)) window.location.assign("/");
  };

  return (
    <SettingsSection
      id="account"
      title={t.settings.account}
      description={t.settings.accountDescription}
      unavailable={!online && t.settings.accountOffline}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold">{user.name}</span>
          <span className="text-caption text-muted-foreground">
            {user.username ? `@${user.username} · ` : ""}
            {user.role_name}
          </span>
        </div>
        <Button
          variant="outline"
          disabled={!online || busy}
          onClick={() => {
            setPurge(false);
            setPassword("");
            clear();
            setConfirmOpen(true);
          }}
        >
          {t.settings.leaveInstance}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t.settings.leaveTitle}
        description={t.settings.leaveDescription}
        confirmLabel={t.settings.leaveConfirm}
        destructive
        pending={busy}
        form={form}
      >
        <form
          id={form}
          onSubmit={(event) => void confirmLeave(event)}
          className="flex flex-col gap-3"
        >
          <div className="flex flex-col gap-1.5">
            <p className="text-caption text-muted-foreground">{t.settings.leaveExportHint}</p>
            <Button
              variant="outline"
              className="self-start"
              disabled={!online || exporting}
              pending={exporting}
              onClick={() => exportNotes("", true, true)}
            >
              {t.settings.exportAll}
            </Button>
          </div>
          <Checkbox
            className="size-6 shrink-0"
            value={purge}
            onValueChange={setPurge}
            label={t.settings.leavePurgeLabel}
          />
          {/* Tells a password manager whose password this is. */}
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={user.username ?? ""}
            readOnly
            hidden
          />
          <FormField label={t.settings.currentPassword}>
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onValueChange={setPassword}
            />
          </FormField>
          {error && <Notice tone="error">{error}</Notice>}
        </form>
      </ConfirmDialog>
    </SettingsSection>
  );
}
