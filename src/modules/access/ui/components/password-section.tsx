import { type SubmitEvent, useState } from "react";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { NewPasswordFields } from "@/modules/access/ui/components/new-password-fields";
import { useNewPassword } from "@/modules/access/ui/hooks/new-password.hook";
import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import { useChangePassword } from "@/modules/access/ui/hooks/users.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

/** Changing one's own password. */
export function PasswordSection() {
  const { user } = useSessionUser();
  const online = useOnline();
  const { change, busy, error } = useChangePassword();
  const [current, setCurrent] = useState("");
  const { password, accepted, clear, fields } = useNewPassword();

  if (!user?.username) return null;

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accepted() || !(await change(current, password))) return;
    setCurrent("");
    clear();
  };

  return (
    <SettingsSection
      id="password"
      title={t.settings.password}
      description={t.settings.passwordDescription}
      unavailable={!online && t.settings.passwordOffline}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <form
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 max-wide:p-3"
      >
        {/* Tells a password manager whose password this is. */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={user.username}
          readOnly
          hidden
        />
        <FormField label={t.settings.currentPassword}>
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onValueChange={setCurrent}
          />
        </FormField>
        <NewPasswordFields {...fields} />
        <Button type="submit" className="self-end" disabled={!online || busy} pending={busy}>
          {t.settings.changePassword}
        </Button>
      </form>
    </SettingsSection>
  );
}
