import { ListMessage } from "@/web/components/shell/list-message";
import { useSaid } from "@/web/hooks/said.hook";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

/** In the place of what the server hasn't answered for yet, said to a screen reader. */
export function Loading({ className }: { className?: string }) {
  const said = useSaid(t.common.loading);
  return (
    <ListMessage render={<output />} className={cn("block", className)}>
      {said}
    </ListMessage>
  );
}
