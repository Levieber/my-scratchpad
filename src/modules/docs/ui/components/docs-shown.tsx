import type { ReactNode } from "react";

import { NoteInputsContext } from "@/modules/blocks/ui/components/note-inputs";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

// A field is drawn as in a note one can edit; `inert` keeps it from being typed in.
const INPUTS = { inputs: [], set: () => false };

/**
 * What a text shows over sample notes. To look at: they have no page to open, and a form has no
 * note to write to. What scrolls is around the inert part, which takes no wheel, touch or key.
 */
export function DocsShown({
  slot,
  className,
  children,
}: {
  slot: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      data-slot={slot}
      aria-label={t.docs.shown}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll area has to take focus
      tabIndex={0}
      className={cn("min-w-0 overflow-x-auto", className)}
    >
      <div inert>
        <NoteInputsContext.Provider value={INPUTS}>{children}</NoteInputsContext.Provider>
      </div>
    </section>
  );
}
