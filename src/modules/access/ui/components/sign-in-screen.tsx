import { WifiOffIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { isValidPassword, isValidUsername, normalizeUsername } from "@/modules/access/domain/users";
import { SignInBanner } from "@/modules/access/ui/components/sign-in-banner";
import type { SignInFailure } from "@/modules/editor/ui/helpers/session";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";
import { useTitle } from "@/shared/ui/hooks/title.hook";

export type SignInHandlers = {
  needsSetup: boolean;
  signIn: (username: string, password: string) => Promise<SignInFailure | null>;
  setup: (input: {
    setup_token: string;
    username: string;
    password: string;
    name?: string;
  }) => Promise<SignInFailure | null>;
};

/**
 * The whole screen of a browser that isn't signed in: username/password sign-in, or first-run
 * owner setup when the server has no credentials yet. Scrolls on its own for short keyboards.
 */
export function SignInScreen({ handlers }: { handlers: SignInHandlers }) {
  const heading = useId();
  const failure = useId();
  const firstField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const setupField = useRef<HTMLInputElement>(null);
  const { needsSetup } = handlers;
  const [setupToken, setSetupToken] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [error, setError] = useState<SignInFailure | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (needsSetup) setupField.current?.focus();
    else firstField.current?.focus();
  }, [needsSetup]);

  useTitle(needsSetup ? t.shell.setupTitle : t.shell.signIn);

  const canSubmit = needsSetup
    ? Boolean(setupToken.trim() && username.trim() && password)
    : Boolean(username.trim() && password);

  const submit = async () => {
    const normalized = normalizeUsername(username);
    if (needsSetup) {
      const nextUsernameError = isValidUsername(normalized) ? null : t.shell.usernameInvalid;
      const nextPasswordError = isValidPassword(password) ? null : t.shell.passwordInvalid;
      setUsernameError(nextUsernameError);
      setPasswordError(nextPasswordError);
      if (nextUsernameError || nextPasswordError) {
        (nextUsernameError ? firstField : passwordField).current?.focus();
        return;
      }
    }
    setPending(true);
    setError(null);
    const failed = needsSetup
      ? await handlers.setup({
          setup_token: setupToken.trim(),
          username: normalized,
          password,
          ...(name.trim() && { name: name.trim() }),
        })
      : await handlers.signIn(username.trim(), password);
    setPending(false);
    setError(failed);
    if (failed !== null) (needsSetup ? setupField : firstField).current?.focus();
  };

  return (
    <div
      data-slot="pad-sign-in"
      className="h-dvh overflow-y-auto pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      <div className="flex min-h-full flex-col wide:grid wide:grid-cols-[minmax(18rem,3fr)_7fr]">
        <SignInBanner />
        <main className="flex flex-1 flex-col items-center justify-center p-4">
          <form
            method="post"
            aria-labelledby={heading}
            className="flex w-full max-w-sm flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSubmit && !pending) void submit();
            }}
          >
            <div className="flex flex-col gap-1.5 text-center">
              <h1 id={heading} className="text-title font-bold text-balance">
                {needsSetup ? t.shell.setupTitle : t.shell.signInTitle}
              </h1>
              <p className="text-sm text-pretty text-muted-foreground">
                {needsSetup ? t.shell.setupNeeded : t.shell.signInNeeded}
              </p>
            </div>
            {needsSetup && (
              <FormField label={t.shell.setupToken}>
                <Input
                  ref={setupField}
                  type="password"
                  name="setup_token"
                  autoComplete="one-time-code"
                  spellCheck={false}
                  value={setupToken}
                  onValueChange={setSetupToken}
                  {...(error !== null && { "aria-invalid": true, "aria-describedby": failure })}
                />
              </FormField>
            )}
            <FormField
              label={t.shell.username}
              hint={needsSetup ? t.shell.usernameHint : undefined}
              error={needsSetup ? (usernameError ?? undefined) : undefined}
            >
              <Input
                ref={firstField}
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
                {...(error !== null && { "aria-invalid": true, "aria-describedby": failure })}
              />
            </FormField>
            {needsSetup && (
              <FormField label={t.shell.displayName}>
                <Input
                  type="text"
                  name="name"
                  autoComplete="name"
                  value={name}
                  onValueChange={setName}
                />
              </FormField>
            )}
            <FormField
              label={t.shell.password}
              hint={needsSetup ? t.shell.passwordHint : undefined}
              error={needsSetup ? (passwordError ?? undefined) : undefined}
            >
              <Input
                ref={passwordField}
                type="password"
                name="password"
                autoComplete={needsSetup ? "new-password" : "current-password"}
                spellCheck={false}
                value={password}
                onValueChange={(value) => {
                  setPassword(value);
                  if (passwordError) setPasswordError(null);
                }}
                {...(error !== null && { "aria-invalid": true, "aria-describedby": failure })}
              />
            </FormField>
            {error !== null && (
              <div id={failure}>
                {error.offline ? (
                  <Notice tone="warning" icon={WifiOffIcon}>
                    {error.message}
                  </Notice>
                ) : (
                  <Notice tone="error">{error.message}</Notice>
                )}
              </div>
            )}
            <Button type="submit" pending={pending} disabled={!canSubmit}>
              {needsSetup ? t.shell.setupSubmit : t.shell.signIn}
            </Button>
          </form>
        </main>
      </div>
    </div>
  );
}
