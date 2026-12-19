import { useState } from "react";

import { Button } from "@/web/components/shell/button";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { Loading } from "@/web/components/shell/loading";
import { Notice } from "@/web/components/shell/notice";
import { useConsent } from "@/web/hooks/consent.hook";
import { useTitle } from "@/web/hooks/title.hook";
import { t } from "@/web/lib/lang";

const hostOf = (uri: string) => {
  const url = new URL(uri);
  return url.host || url.protocol.slice(0, -1);
};

/**
 * What an app asks when it signs in: who it is, what it may do and who its changes are recorded
 * as, for the person to allow or deny. It is the PWA's own screen, so the person's session is
 * what lets them answer; a request the server won't take is told here and sends nothing to the app.
 */
export function ConsentScreen() {
  const { request, refusal, answer, answering, sent } = useConsent();
  const [as, setAs] = useState<"human" | "app">("app");
  useTitle(request ? t.oauth.consentTitle(request.client_name) : t.oauth.invalidTitle);
  return (
    <div
      data-slot="pad-consent"
      className="flex h-dvh justify-center overflow-y-auto p-4 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] items-start wide:items-center"
    >
      <main className="flex w-full max-w-lg flex-col gap-5 rounded-lg border border-border bg-card p-6 max-wide:p-4">
        {refusal !== undefined ? (
          <>
            <h1 className="text-xl font-bold text-balance">{t.oauth.invalidTitle}</h1>
            <Notice tone="error">{refusal}</Notice>
            <p className="text-sm text-muted-foreground">{t.oauth.invalidBody}</p>
          </>
        ) : !request ? (
          <>
            <h1 className="sr-only">{t.oauth.checking}</h1>
            <Loading shape="lines" />
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-balance wrap-break-word">
              {t.oauth.consentTitle(request.client_name)}
            </h1>
            <p className="text-sm text-muted-foreground">{t.oauth.consentIntro}</p>
            <ul className="flex flex-col gap-1.5 text-sm">
              {request.scopes.map((scope) => (
                <li key={scope} className="flex gap-2">
                  <span aria-hidden>•</span>
                  <span>{t.oauth.scopes[scope] ?? scope}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-2">
              <span id="pad-consent-as" className="text-sm font-semibold">
                {t.oauth.writesAs}
              </span>
              <SingleChoice<"human" | "app">
                aria-labelledby="pad-consent-as"
                value={as}
                onValueChange={setAs}
                className="flex-wrap"
              >
                <SingleChoiceItem value="app">{t.oauth.asApp(request.author)}</SingleChoiceItem>
                <SingleChoiceItem value="human">{t.oauth.asHuman}</SingleChoiceItem>
              </SingleChoice>
            </div>
            <p className="text-xs text-muted-foreground wrap-break-word">
              {t.oauth.sendsBackTo(hostOf(request.redirect_uri))}
            </p>
            {sent && <Notice tone="working">{t.oauth.sendingBack}</Notice>}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="outline"
                disabled={answering !== undefined && answering !== "deny"}
                pending={answering === "deny"}
                onClick={() => answer("deny", as)}
              >
                {answering === "deny" ? t.oauth.denying : t.oauth.deny}
              </Button>
              <Button
                disabled={answering !== undefined && answering !== "allow"}
                pending={answering === "allow"}
                onClick={() => answer("allow", as)}
              >
                {answering === "allow" ? t.oauth.allowing : t.oauth.allow}
              </Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
