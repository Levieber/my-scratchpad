import { SearchIcon } from "lucide-react";

import { WORKSPACES } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";
import { Select } from "@/shared/ui/components/controls/select";

/** Clean two-row rail header: workspace picker on top, Command Bar trigger below. */
export function RailHeader({
  workspaceId,
  onWorkspaceChange,
  onOpenCommand,
}: {
  workspaceId: string;
  onWorkspaceChange: (id: string) => void;
  onOpenCommand: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Select
        label="Workspace"
        value={workspaceId}
        options={WORKSPACES.map((w) => ({
          value: w.id,
          label: w.kind === "shared" ? `${w.name} (${w.members})` : `${w.name} · Private`,
        }))}
        onValueChange={onWorkspaceChange}
        className="w-full font-semibold"
      />
      <button
        type="button"
        onClick={onOpenCommand}
        className="flex h-9 w-full items-center gap-2 rounded-md border border-border bg-card px-2.5 text-sm text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <SearchIcon aria-hidden="true" className="size-3.5 flex-none" />
        <span className="min-w-0 flex-1 truncate text-left">Jump or run…</span>
        <kbd className="rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-label text-muted-foreground max-wide:hidden">
          ⌘K
        </kbd>
      </button>
    </div>
  );
}
