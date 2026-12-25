import type { useNewPassword } from "@/modules/access/ui/hooks/new-password.hook";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { t } from "@/shared/ui/helpers/lang";

/** The two fields of `useNewPassword`. */
export function NewPasswordFields({
  next,
  again,
  badLength,
  differs,
}: ReturnType<typeof useNewPassword>["fields"]) {
  return (
    <>
      <FormField
        label={t.settings.newPassword}
        hint={t.shell.passwordHint}
        error={badLength && t.shell.passwordInvalid}
      >
        <Input type="password" autoComplete="new-password" {...next} />
      </FormField>
      <FormField label={t.settings.newPasswordAgain} error={differs && t.settings.passwordsDiffer}>
        <Input type="password" autoComplete="new-password" {...again} />
      </FormField>
    </>
  );
}
