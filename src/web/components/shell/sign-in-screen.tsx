import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/web/components/shell/button";
import { FormField } from "@/web/components/shell/form-field";
import { APP } from "@/web/components/shell/page";
import { SignInBanner } from "@/web/components/shell/sign-in-banner";
import { Input } from "@/web/components/shell/text-input";
import { t } from "@/web/lib/lang";

/**
 * The whole screen of a browser that isn't signed in: the access token, and nothing of the app
 * behind it. It scrolls on its own, for a short screen with its keyboard up.
 */
export function SignInScreen({
  onSignIn,
}: {
  /** Answers why the token didn't sign this browser in, worded for the person, or null. */
  onSignIn: (token: string) => Promise<string | null>;
}) {
  const heading = useId();
  const failure = useId();
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    document.title = `${t.shell.signIn} · ${APP}`;
    field.current?.focus();
    return () => void (document.title = APP);
  }, []);

  const submit = async () => {
    setPending(true);
    setError(null);
    const failed = await onSignIn(value);
    setPending(false);
    setError(failed);
    if (failed !== null) field.current?.focus();
  };

  return (
    <div
      data-slot="pad-sign-in"
      className="h-dvh overflow-y-auto pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      <div className="flex min-h-full flex-col wide:grid wide:grid-cols-2">
        <SignInBanner />
        <main className="flex flex-1 flex-col items-center justify-center p-4">
          <form
            method="post"
            aria-labelledby={heading}
            className="flex w-full max-w-sm flex-col gap-4 rounded-xl border border-border bg-card p-6 max-wide:p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (value && !pending) void submit();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <h1 id={heading} className="text-title font-bold text-balance">
                {t.shell.signInTitle}
              </h1>
              <p className="text-sm text-pretty text-muted-foreground">
                {t.shell.accessTokenNeeded}
              </p>
            </div>
            {/* The account a password manager files the token under: there is only the one. */}
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={APP}
              readOnly
              tabIndex={-1}
              aria-hidden
              className="sr-only"
            />
            <FormField label={t.shell.accessToken}>
              <Input
                ref={field}
                type="password"
                name="password"
                autoComplete="current-password"
                spellCheck={false}
                placeholder="PAD_TOKEN"
                value={value}
                onValueChange={setValue}
                aria-invalid={error !== null || undefined}
                aria-describedby={error === null ? undefined : failure}
              />
            </FormField>
            {error !== null && (
              <p id={failure} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={pending}>
              {t.shell.signIn}
            </Button>
          </form>
        </main>
      </div>
    </div>
  );
}
