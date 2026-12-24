import { LinkIcon, PrinterIcon } from "lucide-react";

import { SharedBrand } from "@/modules/sharing/ui/components/shared-frame";
import { ContentsButton } from "@/modules/sharing/ui/components/shared-outline";
import type { Heading } from "@/modules/sharing/ui/helpers/shared-headings";
import { readSoFar, toTop, usePageScroll } from "@/modules/sharing/ui/hooks/page-scroll.hook";
import { copyLink } from "@/modules/sharing/ui/hooks/shares.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { ThemeSwitcher } from "@/shared/ui/components/frame/theme-switcher";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MoreActionsTrigger,
} from "@/shared/ui/components/overlays/menu";
import { t } from "@/shared/ui/helpers/lang";
import { theme, THEMES } from "@/shared/ui/helpers/theme";
import { cn } from "@/shared/ui/helpers/utils";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** Whether the note's title, or the first line that stands for it, has gone up behind the bar. */
function titlePassed() {
  const title =
    document.querySelector("[data-slot=pad-shared-sheet] h1") ??
    document.querySelector("[data-slot=pad-shared-body] > :first-child");
  const bar = document.querySelector("[data-slot=pad-shared-bar]");
  if (!title || !bar) return false;
  return title.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom;
}

const ACTIONS: Record<string, () => void> = {
  copy: () => void copyLink(location.href),
  // After the menu it was chosen from has closed, and let go of the page's scroll: while it holds
  // it, only the window's own height would print.
  print: () => void setTimeout(() => window.print(), 100),
};
const act = (value: string) => ACTIONS[value]?.();

/** On a phone, everything the bar offers in one menu, so the bar stays one row. */
function PhoneMenu() {
  const chosen = useStore(theme);
  return (
    <Menu onAction={act}>
      <MoreActionsTrigger className="wide:hidden" />
      <MenuContent align="end" className="w-auto min-w-48 print:hidden">
        <MenuItem value="copy">
          <LinkIcon />
          {t.share.copyLink}
        </MenuItem>
        <MenuItem value="print">
          <PrinterIcon />
          {t.visitor.print}
        </MenuItem>
        <MenuSeparator />
        <MenuRadioGroup
          aria-label={t.settings.theme}
          value={chosen}
          onValueChange={(next) => theme.set(THEMES.find((name) => name === next) ?? "system")}
        >
          {THEMES.map((name) => (
            <MenuRadioItem key={name} value={name}>
              {t.theme[name]}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

/**
 * What stays at the top of a shared note: what the page is, the note's title once its own is out
 * of sight, how far a long one has been read, and what a visitor can do with it.
 */
export function SharedBar({
  title,
  headings,
  actions,
}: {
  title: string | undefined;
  /** The note's headings, when it has enough of them to be worth listing. */
  headings: readonly Heading[];
  /** Whether there is, or may still be, a note to copy the link of and print. */
  actions: boolean;
}) {
  const passed = usePageScroll(titlePassed);
  const read = usePageScroll(readSoFar);
  return (
    <>
      <SharedBrand />
      <div className="flex min-w-0 flex-1 items-center">
        {title && passed && (
          <button
            type="button"
            onClick={toTop}
            className="flex min-h-6 min-w-6 animate-in items-center gap-2 rounded-sm text-foreground duration-200 fade-in focus-ring motion-reduce:animate-none"
          >
            <span aria-hidden className="text-muted-foreground">
              /
            </span>
            <span className="truncate font-medium">{title}</span>
          </button>
        )}
      </div>
      {headings.length > 0 && <ContentsButton headings={headings} />}
      {actions && (
        <>
          <Button
            variant="outline"
            size="sm"
            className="text-foreground max-wide:hidden"
            onClick={() => act("copy")}
          >
            <LinkIcon />
            {t.share.copyLink}
          </Button>
          <IconButton
            label={t.visitor.print}
            size="icon-sm"
            className="max-wide:hidden"
            onClick={() => act("print")}
          >
            <PrinterIcon />
          </IconButton>
          <PhoneMenu />
        </>
      )}
      <ThemeSwitcher className={cn(actions && "max-wide:hidden")} />
      {read >= 0 && (
        <span
          aria-hidden
          data-slot="pad-shared-progress"
          className="absolute inset-x-0 -bottom-px h-0.5 origin-left bg-primary"
          style={{ transform: `scaleX(${read / 100})` }}
        />
      )}
    </>
  );
}
