import { useState } from "react";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { refusal } from "@/app/ui/helpers/failures";
import { redirectProblem } from "@/modules/access/domain/oauth";
import { useRedirects } from "@/modules/access/ui/hooks/redirects.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { wordRule } from "@/shared/i18n";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { dictionary, t } from "@/shared/ui/helpers/lang";

/** Exact non-loopback OAuth redirect URIs trusted by this account (plus server-wide env entries). */
export function RedirectsSection() {
  const { env, user, loading, open, add, adding, remove, busy, removing } = useRedirects();
  const online = useOnline();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  if (open) return null;

  const submit = async () => {
    const uri = value.trim();
    if (!uri) {
      setError(t.settings.redirectEmpty);
      return;
    }
    const problem = redirectProblem(uri);
    if (problem !== undefined) {
      setError(wordRule(dictionary, problem));
      return;
    }
    setError("");
    try {
      await add(uri);
      setValue("");
    } catch (e) {
      setError(refusal(e));
    }
  };

  return (
    <SettingsSection
      id="redirects"
      title={t.settings.redirects}
      description={t.settings.redirectsDescription}
      unavailable={!online && !loading && t.settings.redirectsOffline}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3"
      >
        <div className="flex flex-col gap-3 wide:flex-row wide:items-start wide:gap-2">
          <FormField
            label={t.settings.redirectLabel}
            hint={t.settings.redirectHint}
            error={error || undefined}
            className="min-w-0 flex-1"
          >
            <Input
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError("");
              }}
              placeholder={t.settings.redirectPlaceholder}
              disabled={!online || adding}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              className="font-mono"
            />
          </FormField>
          <Button
            type="submit"
            disabled={!online || adding}
            pending={adding}
            className="self-start wide:mt-5"
          >
            {t.settings.redirectAdd}
          </Button>
        </div>
      </form>

      {loading && <Loading shape="rows" />}
      {removing && (
        <Notice tone="working">{t.settings.redirectRemoving(removing.redirect_uri)}</Notice>
      )}
      {!loading && user.length === 0 && (
        <p className="text-sm text-muted-foreground">{t.settings.redirectsNone}</p>
      )}
      {user.length > 0 && (
        <ul className="flex flex-col gap-2">
          {user.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
            >
              <span className="min-w-0 flex-1 basis-56 break-all font-mono text-xs text-foreground">
                {item.redirect_uri}
              </span>
              <Button
                variant="outline"
                disabled={!online || (busy && removing?.id !== item.id)}
                pending={removing?.id === item.id}
                aria-label={t.settings.redirectRemoveNamed(item.redirect_uri)}
                onClick={() => remove(item)}
              >
                {t.settings.redirectRemove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!loading && env.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            {t.settings.redirectsServerTitle}
          </p>
          <ul className="flex flex-col gap-1.5">
            {env.map((uri) => (
              <li
                key={uri}
                className="rounded-lg border border-border bg-card/50 px-3.5 py-2.5 break-all font-mono text-xs text-muted-foreground max-wide:px-3"
              >
                {uri}
              </li>
            ))}
          </ul>
        </div>
      )}
    </SettingsSection>
  );
}
