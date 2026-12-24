import { type SubmitEvent, useRef, useState } from "react";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { isValidPassword } from "@/modules/access/domain/users";
import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import { useChangePassword } from "@/modules/access/ui/hooks/users.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

const EMPTY = { current: "", next: "", again: "" };

/**
 * Changing one's own password. The new one is typed twice, since a slip would lock its person out
 * of the next sign-in.
 */
export function PasswordSection() {
  const { user } = useSessionUser();
  const online = useOnline();
  const { change, busy, error } = useChangePassword();
  const [typed, setTyped] = useState(EMPTY);
  const [checked, setChecked] = useState(false);
  const nextField = useRef<HTMLInputElement>(null);
  const againField = useRef<HTMLInputElement>(null);

  if (!user?.username) return null;

  const set = (field: keyof typeof EMPTY) => (value: string) =>
    setTyped((before) => ({ ...before, [field]: value }));
  const badLength = !isValidPassword(typed.next);
  const differs = typed.next !== typed.again;

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (badLength || differs) {
      setChecked(true);
      (badLength ? nextField : againField).current?.focus();
      return;
    }
    if (!(await change(typed.current, typed.next))) return;
    setTyped(EMPTY);
    setChecked(false);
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
            value={typed.current}
            onValueChange={set("current")}
          />
        </FormField>
        <FormField
          label={t.settings.newPassword}
          hint={t.shell.passwordHint}
          error={checked && badLength && t.shell.passwordInvalid}
        >
          <Input
            ref={nextField}
            type="password"
            autoComplete="new-password"
            value={typed.next}
            onValueChange={set("next")}
          />
        </FormField>
        <FormField
          label={t.settings.newPasswordAgain}
          error={checked && !badLength && differs && t.settings.passwordsDiffer}
        >
          <Input
            ref={againField}
            type="password"
            autoComplete="new-password"
            value={typed.again}
            onValueChange={set("again")}
          />
        </FormField>
        <Button type="submit" className="self-end" disabled={!online || busy} pending={busy}>
          {t.settings.changePassword}
        </Button>
      </form>
    </SettingsSection>
  );
}
