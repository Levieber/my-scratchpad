import { t } from "@/shared/ui/helpers/lang";
import { working } from "@/shared/ui/helpers/working";
import { useSaid } from "@/shared/ui/hooks/said.hook";
import { useStore } from "@/shared/ui/hooks/store.hook";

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
