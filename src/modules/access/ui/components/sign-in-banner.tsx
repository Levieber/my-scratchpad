import { BotIcon, FileTextIcon, WifiOffIcon } from "lucide-react";

import { APP } from "@/shared/ui/helpers/app-name";
import { t } from "@/shared/ui/helpers/lang";

/**
 * What a visitor at the sign-in screen has reached: the app's name and what it is for, beside and
 * narrower than the form on a wide screen and above it on a phone, which keeps only the first two lines.
 */
export function SignInBanner() {
  const points = [
    { icon: FileTextIcon, text: t.shell.bannerNotes },
    { icon: BotIcon, text: t.shell.bannerAgents },
    { icon: WifiOffIcon, text: t.shell.bannerOffline },
  ];
  return (
    <header
      data-slot="pad-sign-in-banner"
      className="flex flex-col justify-center border-border bg-accent px-4 py-5 wide:border-r wide:p-10"
    >
      <div className="mx-auto flex w-full max-w-sm flex-col gap-6 wide:max-w-md">
        <div className="flex items-center gap-3 wide:flex-col wide:items-start wide:gap-5">
          <img src="/icon.svg" alt="" width={64} height={64} className="size-12 wide:size-16" />
          <div className="flex min-w-0 flex-col gap-1">
            <p translate="no" className="text-title font-bold wide:text-3xl">
              {APP}
            </p>
            <p className="text-sm text-pretty text-accent-foreground wide:text-base">
              {t.shell.bannerTagline}
            </p>
          </div>
        </div>
        <ul className="flex flex-col gap-3 text-sm max-wide:hidden">
          {points.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-2.5">
              <Icon aria-hidden className="mt-0.5 size-4 flex-none text-accent-foreground" />
              <span className="text-pretty">{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </header>
  );
}
