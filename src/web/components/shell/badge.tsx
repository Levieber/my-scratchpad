import type { ComponentProps } from "react";

import { Badge as BaseBadge } from "@/web/components/ui/badge";

/** An inline label pill (`default`, `secondary`, `outline`, `destructive`, `ghost`, `link`). */
export function Badge(props: ComponentProps<typeof BaseBadge>) {
  return <BaseBadge {...props} />;
}
