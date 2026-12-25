import { useId, useRef, useState } from "react";

import { isValidPassword, isValidUsername, normalizeUsername } from "@/modules/access/domain/users";
import { LinkPage } from "@/modules/access/ui/components/link-page";
import { useInvite } from "@/modules/access/ui/hooks/link.hook";
import { dateTime } from "@/modules/notes/ui/helpers/listing";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

/**
 * Standalone page for accepting a single-use invite link (`/invite#<token>`). Runs without the
 * workspace shell so an invited person can create an account before signing in.
 */
export function InvitePage({ token }: { token: string }) {
  const heading = useId();
  const failure = useId();
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const { submitError, pending, accept, ...link } = useInvite(token);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  return (
    <LinkPage
      heading={heading}
      title={t.users.inviteTitle}
      subtitle={
        link.preview &&
        `${t.users.inviteSubtitle(link.preview.role_name)} · ${t.users.expires(dateTime(link.preview.expires_at))}`
      }
      loading={link.loading}
      unavailable={link.unavailable}
    >
      <form
        method="post"
        aria-labelledby={heading}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const normalized = normalizeUsername(username);
          const nextUsernameError = isValidUsername(normalized) ? null : t.shell.usernameInvalid;
          const nextPasswordError = isValidPassword(password) ? null : t.shell.passwordInvalid;
          setUsernameError(nextUsernameError);
          setPasswordError(nextPasswordError);
          if (nextUsernameError || nextPasswordError) {
            (nextUsernameError ? usernameRef : passwordRef).current?.focus();
            return;
          }
          void accept({
            username: normalized,
            password,
            ...(name.trim() && { name: name.trim() }),
          });
        }}
      >
        <FormField
          label={t.shell.username}
          hint={t.shell.usernameHint}
          error={usernameError ?? undefined}
        >
          <Input
            ref={usernameRef}
            type="text"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onValueChange={(value) => {
              setUsername(value);
              if (usernameError) setUsernameError(null);
            }}
            {...(submitError !== null && {
              "aria-invalid": true,
              "aria-describedby": failure,
            })}
          />
        </FormField>
        <FormField label={t.shell.displayName}>
          <Input type="text" name="name" autoComplete="name" value={name} onValueChange={setName} />
        </FormField>
        <FormField
          label={t.shell.password}
          hint={t.shell.passwordHint}
          error={passwordError ?? undefined}
        >
          <Input
            ref={passwordRef}
            type="password"
            name="password"
            autoComplete="new-password"
            spellCheck={false}
            value={password}
            onValueChange={(value) => {
              setPassword(value);
              if (passwordError) setPasswordError(null);
            }}
            {...(submitError !== null && {
              "aria-invalid": true,
              "aria-describedby": failure,
            })}
          />
        </FormField>
        {submitError !== null && (
          <div id={failure}>
            <Notice tone="error">{submitError}</Notice>
          </div>
        )}
        <Button type="submit" pending={pending} disabled={!username.trim() || !password}>
          {t.users.inviteSubmit}
        </Button>
      </form>
    </LinkPage>
  );
}
