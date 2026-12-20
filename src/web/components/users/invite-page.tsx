import { useId, useState } from "react";

import { PAGES } from "@/shared/pages";
import { Button } from "@/web/components/shell/button";
import { FormField } from "@/web/components/shell/form-field";
import { Loading } from "@/web/components/shell/loading";
import { Notice } from "@/web/components/shell/notice";
import { SignInBanner } from "@/web/components/shell/sign-in-banner";
import { Input } from "@/web/components/shell/text-input";
import { useInvite } from "@/web/hooks/invite.hook";
import { useTitle } from "@/web/hooks/title.hook";
import { t } from "@/web/lib/lang";
import { dateTime } from "@/web/lib/listing";

/**
 * Standalone page for accepting a single-use invite link (`/invite/:token`). Runs without the
 * workspace shell so an invited person can create an account before signing in.
 */
export function InvitePage({ token }: { token: string }) {
  const heading = useId();
  const failure = useId();
  const { preview, loading, unavailableMessage, submitError, pending, accept } = useInvite(token);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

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
              <div className="flex flex-col gap-3">
                <Notice tone="warning">{unavailableMessage}</Notice>
                <Button
                  variant="outline"
                  render={<a href={PAGES.home} aria-label={t.users.backToApp} />}
                >
                  {t.users.backToApp}
                </Button>
              </div>
            ) : (
              <form
                method="post"
                aria-labelledby={heading}
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (username.trim() && password && !pending) {
                    void accept({
                      username: username.trim(),
                      password,
                      ...(name.trim() && { name: name.trim() }),
                    });
                  }
                }}
              >
                <FormField label={t.shell.username}>
                  <Input
                    type="text"
                    name="username"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={username}
                    onValueChange={setUsername}
                    aria-invalid={submitError !== null || undefined}
                    aria-describedby={submitError === null ? undefined : failure}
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
                <FormField label={t.shell.password}>
                  <Input
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    spellCheck={false}
                    value={password}
                    onValueChange={setPassword}
                    aria-invalid={submitError !== null || undefined}
                    aria-describedby={submitError === null ? undefined : failure}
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
