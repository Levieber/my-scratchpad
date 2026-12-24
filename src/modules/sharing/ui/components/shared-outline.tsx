import { TableOfContentsIcon } from "lucide-react";
import { type MouseEvent, useRef, useState } from "react";

import { opensElsewhere } from "@/app/ui/helpers/routes";
import {
  goToHeading,
  type Heading,
  headingHref,
  headingRead,
} from "@/modules/sharing/ui/helpers/shared-headings";
import { usePageScroll } from "@/modules/sharing/ui/hooks/page-scroll.hook";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { Button } from "@/shared/ui/components/controls/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

function Links({ headings, onGo }: { headings: readonly Heading[]; onGo?: () => void }) {
  const reading = usePageScroll(headingRead);
  const follow = (e: MouseEvent, id: string) => {
    if (opensElsewhere(e)) return;
    e.preventDefault();
    onGo?.();
    goToHeading(id);
  };
  return (
    <ul className="flex flex-col border-l border-border text-caption">
      {headings.map(({ id, text, level }) => (
        <li key={id}>
          <a
            href={headingHref(id)}
            aria-current={id === reading ? "location" : undefined}
            onClick={(e) => follow(e, id)}
            className={cn(
              "-ml-px block min-h-6 rounded-r-sm border-l-2 border-transparent py-0.5 pr-1 pl-3 wrap-anywhere text-muted-foreground hover:text-foreground focus-ring aria-[current]:border-primary aria-[current]:font-medium aria-[current]:text-foreground",
              level === 3 && "pl-6",
            )}
          >
            {text}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** A long note's headings, in the margin beside its sheet where there is room for them. */
export const SharedOutline = ({ headings }: { headings: readonly Heading[] }) => (
  <nav
    aria-label={t.visitor.onThisPage}
    data-slot="pad-shared-outline"
    className="sticky top-19 col-start-3! row-start-1 ml-7 hidden max-h-[calc(100dvh-6rem)] max-w-64 flex-col gap-2 self-start overflow-y-auto min-[1440px]:flex print:hidden"
  >
    <SectionLabel render={<p />}>{t.visitor.onThisPage}</SectionLabel>
    <Links headings={headings} />
  </nav>
);

/** The same headings where the margin is too narrow: behind a button in the bar. */
export function ContentsButton({ headings }: { headings: readonly Heading[] }) {
  const [open, setOpen] = useState(false);
  const left = useRef(false);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        left.current = false;
        setOpen(next);
      }}
    >
      <PopoverTrigger
        aria-label={t.visitor.contents}
        render={<Button variant="ghost" size="sm" className="min-[1440px]:hidden" />}
      >
        <TableOfContentsIcon />
        <span className="max-wide:hidden">{t.visitor.contents}</span>
      </PopoverTrigger>
      <PopoverContent
        aria-label={t.visitor.onThisPage}
        align="end"
        // The bar stays put as the page scrolls, and so does this: the browser would otherwise scroll
        // the page to clear the bar for a link in it that takes the focus.
        positionMethod="fixed"
        // The heading gone to has the focus: closing doesn't take it back to the button.
        finalFocus={() => !left.current}
        className="max-h-[min(24rem,70dvh)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto print:hidden"
      >
        <Links
          headings={headings}
          onGo={() => {
            left.current = true;
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
