import { useId, useRef, useState } from "react";

import { isValidPassword, isValidUsername, normalizeUsername } from "@/modules/access/domain/users";
import { SignInBanner } from "@/modules/access/ui/components/sign-in-banner";
import { useInvite } from "@/modules/access/ui/hooks/invite.hook";
import { dateTime } from "@/modules/notes/ui/helpers/listing";
import { PAGES } from "@/shared/domain/pages";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";
import { useTitle } from "@/shared/ui/hooks/title.hook";

/**
 * Standalone page for accepting a single-use invite link (`/invite#<token>`). Runs without the
 * workspace shell so an invited person can create an account before signing in.
 */
export function InvitePage({ token }: { token: string }) {
  const heading = useId();
  const failure = useId();
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const { preview, loading, unavailableMessage, submitError, pending, accept } = useInvite(token);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useTitle(t.users.inviteTitle);

  return (
    <div
      data-slot="pad-invite-page"
      className="h-dvh overflow-y-auto pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      <div className="flex min-h-full flex-col wide:grid wide:grid-cols-[minmax(18rem,3fr)_7fr]">
        <SignInBanner />
        <main className="flex flex-1 flex-col items-center justify-center p-4">
          <div className="flex w-full max-w-sm flex-col gap-4">
            <div className="flex flex-col gap-1.5 text-center">
              <h1 id={heading} className="text-title font-bold text-balance">
                {t.users.inviteTitle}
              </h1>
              {preview && preview.status === "valid" && (
                <p className="text-sm text-pretty text-muted-foreground">
                  {t.users.inviteSubtitle(preview.role_name)} ·{" "}
                  {t.users.expires(dateTime(preview.expires_at))}
                </p>
              )}
            </div>
            {loading ? (
              <Loading shape="rows" />
            ) : unavailableMessage ? (
              <AlertCard
                slot="pad-invite-unavailable"
                tone="warning"
                action={
                  <Button
                    variant="outline"
                    render={<a href={PAGES.home} aria-label={t.users.backToApp} />}
                  >
                    {t.users.backToApp}
                  </Button>
                }
              >
                <output>{unavailableMessage}</output>
              </AlertCard>
            ) : (
              <form
                method="post"
                aria-labelledby={heading}
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const normalized = normalizeUsername(username);
                  const nextUsernameError = isValidUsername(normalized)
                    ? null
                    : t.shell.usernameInvalid;
                  const nextPasswordError = isValidPassword(password)
                    ? null
                    : t.shell.passwordInvalid;
                  setUsernameError(nextUsernameError);
                  setPasswordError(nextPasswordError);
                  if (nextUsernameError || nextPasswordError) {
                    (nextUsernameError ? usernameRef : passwordRef).current?.focus();
                    return;
                  }
                  if (!pending) {
                    void accept({
                      username: normalized,
                      password,
                      ...(name.trim() && { name: name.trim() }),
                    });
                  }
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
                  <Input
                    type="text"
                    name="name"
                    autoComplete="name"
                    value={name}
                    onValueChange={setName}
                  />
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
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
