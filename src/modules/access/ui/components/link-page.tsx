import type { ReactNode } from "react";

import { SignInBanner } from "@/modules/access/ui/components/sign-in-banner";
import { PAGES } from "@/shared/domain/pages";
import { Button } from "@/shared/ui/components/controls/button";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { useTitle } from "@/shared/ui/hooks/title.hook";

type LinkPageProps = {
  /** The heading's id, which names the form in `children`. */
  heading: string;
  title: string;
  subtitle: string | null;
  loading: boolean;
  /** Why the link can't be used, shown in place of `children`. */
  unavailable: string | null;
  children: ReactNode;
};

/**
 * What a single-use link opens (`useLink`): a page without the workspace shell, for someone who
 * isn't signed in.
 */
export function LinkPage({
  heading,
  title,
  subtitle,
  loading,
  unavailable,
  children,
}: LinkPageProps) {
  useTitle(title);
  return (
    <div
      data-slot="pad-link-page"
      className="h-dvh overflow-y-auto pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      <div className="flex min-h-full flex-col wide:grid wide:grid-cols-[minmax(18rem,3fr)_7fr]">
        <SignInBanner />
        <main className="flex flex-1 flex-col items-center justify-center p-4">
          <div className="flex w-full max-w-sm flex-col gap-4">
            <div className="flex flex-col gap-1.5 text-center">
              <h1 id={heading} className="text-title font-bold text-balance">
                {title}
              </h1>
              {subtitle && <p className="text-sm text-pretty text-muted-foreground">{subtitle}</p>}
            </div>
            {loading ? (
              <Loading shape="rows" />
            ) : unavailable ? (
              <AlertCard
                slot="pad-link-unavailable"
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
                <output>{unavailable}</output>
              </AlertCard>
            ) : (
              children
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
