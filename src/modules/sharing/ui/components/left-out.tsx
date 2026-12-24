import { LockIcon } from "lucide-react";

import { t } from "@/shared/ui/helpers/lang";

/**
 * Said once, under a shared note, when it leaves something out (a link to a note that isn't
 * shared, a view showing none): what a visitor can do about it. "Whoever sent you this link",
 * since the page doesn't say who wrote the note.
 */
export function LeftOut() {
  return (
    <p className="mt-6 flex items-start gap-2 border-t border-border pt-3 text-sm text-muted-foreground">
      <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      {t.visitor.leftOut}
    </p>
  );
}
