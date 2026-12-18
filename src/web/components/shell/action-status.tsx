import { useSaid } from "@/web/hooks/said.hook";
import { useStore } from "@/web/hooks/store.hook";
import { t } from "@/web/lib/lang";
import { working } from "@/web/lib/working";

/**
 * The one live region that tells a screen reader an action is working (a `Button` with `pending`
 * counts itself in), so the words are never part of the button's name.
 */
export function ActionStatus() {
  const said = useSaid(useStore(working) > 0 ? t.common.working : "");
  return (
    // In a div: an <output> that is a direct child of the root stands for a loading screen.
    <div className="sr-only">
      <output data-slot="pad-action-status">{said}</output>
    </div>
  );
}
