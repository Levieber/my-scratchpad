import { useId } from "react";

import { LinkPage } from "@/modules/access/ui/components/link-page";
import { NewPasswordFields } from "@/modules/access/ui/components/new-password-fields";
import { useReset } from "@/modules/access/ui/hooks/link.hook";
import { useNewPassword } from "@/modules/access/ui/hooks/new-password.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

/** Setting a new password with a reset link (`/reset#<token>`), then signing in with it. */
export function ResetPage({ token }: { token: string }) {
  const heading = useId();
  const link = useReset(token);
  const { password, accepted, fields } = useNewPassword();
  const username = link.preview?.username ?? "";

  return (
    <LinkPage
      heading={heading}
      title={t.users.resetTitle}
      subtitle={link.preview && t.users.resetSubtitle(username)}
      loading={link.loading}
      unavailable={link.unavailable}
    >
      <form
        method="post"
        aria-labelledby={heading}
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (accepted()) void link.accept(password);
        }}
      >
        {/* Tells a password manager whose password this is. */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={username}
          readOnly
          hidden
        />
        <NewPasswordFields {...fields} />
        {link.submitError !== null && <Notice tone="error">{link.submitError}</Notice>}
        <Button type="submit" pending={link.pending}>
          {t.users.resetSubmit}
        </Button>
      </form>
    </LinkPage>
  );
}
