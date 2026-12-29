import { ChevronDownIcon } from "lucide-react";
import { type MouseEvent, type Ref, useRef, useState } from "react";

import { opensElsewhere } from "@/app/ui/helpers/routes";
import { go } from "@/app/ui/hooks/route.hook";
import type { AccountNavGroup } from "@/modules/access/ui/components/account-nav";
import { type AccountPage, PAGES } from "@/shared/domain/pages";
import { Row } from "@/shared/ui/components/content/row";
import { Button } from "@/shared/ui/components/controls/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

type AccountLinksProps = { groups: AccountNavGroup[]; current: AccountPage };

/** The links to the pages of Account & access, under the name of each group. */
export function AccountLinks({
  groups,
  current,
  className,
  currentRef,
  onOpen,
}: AccountLinksProps & {
  className?: string;
  currentRef?: Ref<HTMLAnchorElement>;
  /** Runs once a link was followed here, not in a tab of its own. */
  onOpen?: () => void;
}) {
  return (
    <nav aria-label={t.accountNav.nav} className={cn("flex min-w-0 flex-col gap-4", className)}>
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <span className="px-2 text-label font-semibold uppercase tracking-wide text-muted-foreground">
            {group.label}
          </span>
          <div className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const isCurrent = item.page === current;
              const link = {
                ref: isCurrent ? currentRef : undefined,
                href: PAGES[item.page],
                "aria-current": isCurrent ? ("page" as const) : undefined,
                onClick: (event: MouseEvent<HTMLAnchorElement>) => {
                  if (opensElsewhere(event)) return;
                  event.preventDefault();
                  go(item.page);
                  onOpen?.();
                },
              };
              return (
                <Row
                  key={item.page}
                  current={isCurrent}
                  render={<a {...link} />}
                  className="focus-ring flex min-h-8 items-center gap-2 px-2.5 text-sm data-current:font-semibold"
                >
                  <span
                    aria-hidden
                    className="flex flex-none text-muted-foreground group-data-current/row:text-primary [&_svg]:size-4"
                  >
                    {item.icon}
                  </span>
                  <span className="min-w-0 truncate">{item.label}</span>
                </Row>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

/**
 * The same links behind one button that says which page this is, for where there is no room beside
 * the content: in sight, they would push it out of a phone's screen.
 */
export function AccountMenu({
  groups,
  current,
  className,
}: AccountLinksProps & { className?: string }) {
  const [open, setOpen] = useState(false);
  const currentLink = useRef<HTMLAnchorElement>(null);
  const here = groups.flatMap((group) => group.items).find((item) => item.page === current);
  if (!here) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            className={cn("w-full max-w-sm justify-start gap-2", className)}
            aria-label={t.accountNav.menu(here.label)}
          />
        }
      >
        {here.icon}
        <span className="min-w-0 flex-1 truncate text-left">{here.label}</span>
        <ChevronDownIcon aria-hidden className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t.accountNav.title}
        initialFocus={currentLink}
        className="max-h-(--available-height) overflow-y-auto p-2"
      >
        <AccountLinks
          groups={groups}
          current={current}
          currentRef={currentLink}
          onOpen={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
