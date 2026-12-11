import { ArrowLeftIcon } from "lucide-react";

import { IconButton } from "@/web/components/shell/icon-button";
import { RailToggle } from "@/web/components/shell/workspace-rail";
import { go } from "@/web/hooks/route.hook";

/** Leading controls for workspace utility pages (/agents, /shared, /trash, /settings): rail toggle and back. */
export function PageNav() {
  return (
    <div className="flex flex-none items-center gap-1">
      <RailToggle />
      <IconButton label="Back to notes" onClick={() => go("notes")}>
        <ArrowLeftIcon />
      </IconButton>
    </div>
  );
}
