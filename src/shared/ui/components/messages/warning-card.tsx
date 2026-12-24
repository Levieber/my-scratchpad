import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { wholeId } from "@/shared/ui/helpers/whole-id";
import { useSaid } from "@/shared/ui/hooks/said.hook";

/** What is wrong and what it means, read out when it appears. */
export function WarningCard({
  slot,
  icon,
  title,
  body,
  action,
}: {
  /** Its `data-slot`, `pad-*`. */
  slot: string;
  icon: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const said = { title: useSaid(title), body: useSaid(body) };
  return (
    <AlertCard slot={slot} tone="warning" icon={icon} action={action}>
      {/* Its room is kept from the start: the words arrive a frame later, to be read out. */}
      <output className="flex min-h-10 flex-col gap-0.5">
        <span className="font-semibold">{said.title}</span>
        <span className="text-caption text-pretty text-muted-foreground">{wholeId(said.body)}</span>
      </output>
    </AlertCard>
  );
}
