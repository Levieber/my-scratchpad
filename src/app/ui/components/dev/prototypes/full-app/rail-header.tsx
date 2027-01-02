import { PlusIcon, ScissorsIcon, SearchIcon } from "lucide-react";
import { useState } from "react";

import { WORKSPACES } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";
import { Button } from "@/shared/ui/components/controls/button";
import { Select } from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";

export function RailHeader({
  workspaceId,
  onWorkspaceChange,
  onOpenQuickPad,
  onNewNote,
  onSearch,
}: {
  workspaceId: string;
  onWorkspaceChange: (id: string) => void;
  onOpenQuickPad: () => void;
  onNewNote: () => void;
  onSearch: (query: string) => void;
}) {
  const [query, setQuery] = useState("");
  return (
    <>
      <div className="flex items-center justify-between gap-1.5">
        <span className="min-w-0 flex-1 truncate pl-1 text-title font-bold">Scratchpad</span>
        <Button size="sm" variant="outline" onClick={onOpenQuickPad}>
          <ScissorsIcon />
          Jot
        </Button>
        <Button size="sm" onClick={onNewNote}>
          <PlusIcon />
          New
        </Button>
      </div>
      <Select
        label="Workspace"
        value={workspaceId}
        options={WORKSPACES.map((w) => ({
          value: w.id,
          label: w.kind === "shared" ? `${w.name} (${w.members})` : `${w.name} · Private`,
        }))}
        onValueChange={onWorkspaceChange}
        className="w-full"
      />
      <div className="relative flex items-center">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
        />
        <Input
          aria-label="Search notes"
          className="h-9 bg-card pl-8"
          value={query}
          onValueChange={setQuery}
          placeholder="Search notes…"
          onKeyDown={(e) => {
            if (e.key === "Enter") onSearch(query.trim());
          }}
        />
      </div>
    </>
  );
}
