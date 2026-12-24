import { ArrowLeftIcon } from "lucide-react";

import { go } from "@/app/ui/hooks/route.hook";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { t } from "@/shared/ui/helpers/lang";

/** Leading controls for workspace utility pages (/agents, /shared, /trash, /settings): rail toggle and back. */
export function PageNav() {
  return (
    <div className="flex flex-none items-center gap-1">
      <RailToggle />
      <IconButton label={t.shell.backToNotes} onClick={() => go("notes")}>
        <ArrowLeftIcon />
      </IconButton>
    </div>
  );
}
