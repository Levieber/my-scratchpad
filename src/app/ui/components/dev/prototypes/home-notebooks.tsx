import { PlusIcon, SearchIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ShowAll } from "@/shared/ui/components/content/show-all";
import { Button } from "@/shared/ui/components/controls/button";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { cn } from "@/shared/ui/helpers/utils";

import { EmptyNotebooks, NotebookCardA, NotebookCardB } from "./home-notebooks-cards";
import { HomeFooterSections, WorkspaceToolbar } from "./home-notebooks-footer";
import { AgentStrip, PinnedSection, PinReplacePanel } from "./home-notebooks-parts";
import type { PrototypeProps } from "./starter";
import { PINS, RECENT_NOTES, type SamplePin, VIEWS } from "./stationery-pins-data";
import { type SampleSpace, SPACES, WORKSPACES } from "./stationery-spaces-data";
import { type CoverTone, MAX_PINS, type PaperStyle } from "./stationery-tokens";

function HomeNotebooks({
  direction,
  bare = false,
  state = "full",
}: PrototypeProps & { direction: "a" | "b" }) {
  const isEmpty = state === "empty";
  const seq = useRef(1);
  const [workspaceId, setWorkspaceId] = useState("personal");
  const [pins, setPins] = useState<SamplePin[]>(() =>
    isEmpty ? [] : state === "busy" ? [...PINS] : PINS.slice(0, 4).concat(PINS.slice(8)),
  );
  const [agentReviewed, setAgentReviewed] = useState(false);
  const [showAllSpaces, setShowAllSpaces] = useState(false);
  const [replacingFor, setReplacingFor] = useState<string | null>(null);
  const [editingSpaceId, setEditingSpaceId] = useState<string | null>(null);
  const [spaceStyles, setSpaceStyles] = useState<
    Record<string, { cover: CoverTone; paper: PaperStyle }>
  >({});

  const workspace = WORKSPACES.find((w) => w.id === workspaceId) ?? WORKSPACES[0]!;
  const spaces = isEmpty ? [] : SPACES.filter((s) => s.workspaceId === workspace.id);
  const wsPins = isEmpty ? [] : pins.filter((p) => p.workspaceId === workspace.id);
  const views = isEmpty ? [] : VIEWS.filter((v) => v.workspaceId === workspace.id);
  const recent = isEmpty ? [] : RECENT_NOTES.filter((n) => n.workspaceId === workspace.id);
  const visibleSpaces = showAllSpaces ? spaces : spaces.slice(0, 4);
  const unreviewed =
    isEmpty || agentReviewed
      ? 0
      : workspace.id === "personal"
        ? 3
        : workspace.id === "studio"
          ? 1
          : 0;

  const styleOf = (s: SampleSpace) => spaceStyles[s.id] ?? { cover: s.cover, paper: s.paper };

  const makePin = (title: string, excerpt: string, tint: CoverTone): SamplePin => ({
    id: `pin-new-${seq.current++}`,
    workspaceId: workspace.id,
    title,
    excerpt,
    tint,
    author: "You",
    updated: "Just now",
  });

  const tryPin = (title: string) => {
    if (wsPins.length >= MAX_PINS) {
      setReplacingFor(title);
      return;
    }
    setPins((prev) => [
      makePin(title, "Pinned from Recent — stays handy without taking a Space slot.", "terracotta"),
      ...prev,
    ]);
    toast.success(`Pinned “${title}”`);
  };

  const replacePin = (dropId: string) => {
    if (!replacingFor) return;
    const dropped = pins.find((p) => p.id === dropId);
    setPins((prev) => [
      makePin(replacingFor, "Replaced an older pin when the 8-pin tray was full.", "amber"),
      ...prev.filter((p) => p.id !== dropId),
    ]);
    setReplacingFor(null);
    toast.success(`Pinned “${replacingFor}” (unpinned “${dropped?.title ?? "older"}”)`);
  };

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title={direction === "a" ? "Home" : "Desk & Shelf"}
          actions={[
            { value: "pad", label: "Quick jot", short: "Jot" },
            { value: "new", label: "New note", short: "New", icon: <PlusIcon />, primary: true },
          ]}
          onAction={(a) => toast(a === "pad" ? "Opens Waiter’s pad" : "Opens a blank note")}
        />
      }
      toolbar={
        <WorkspaceToolbar
          workspace={workspace}
          onSelect={(next) => {
            setWorkspaceId(next);
            setReplacingFor(null);
            setShowAllSpaces(false);
          }}
        />
      }
    >
      <Button
        variant="outline"
        className="h-10 w-full justify-start gap-2 bg-card px-3 font-normal text-muted-foreground hover:bg-card dark:bg-card dark:hover:bg-card"
        onClick={() => toast("Opens search across this workspace")}
      >
        <SearchIcon className="flex-none" />
        <span className="min-w-0 flex-1 truncate text-left">
          Search {workspace.name} notes, tags, or commands…
        </span>
      </Button>

      {unreviewed > 0 && (
        <AgentStrip
          count={unreviewed}
          workspaceName={workspace.name}
          onMarkReviewed={() => {
            setAgentReviewed(true);
            toast.success("Marked agent changes reviewed");
          }}
        />
      )}

      {replacingFor && (
        <PinReplacePanel
          title={replacingFor}
          pins={wsPins}
          onReplace={replacePin}
          onCancel={() => setReplacingFor(null)}
        />
      )}

      {direction === "b" && (
        <PinnedSection
          direction={direction}
          pins={wsPins}
          onUnpin={(id) => setPins((prev) => prev.filter((p) => p.id !== id))}
          onTestLimit={() => tryPin("May bank reconciliation notes")}
        />
      )}

      <PageSection
        id={`notebooks-${direction}`}
        title={direction === "a" ? "Notebooks (Spaces)" : "Notebook shelf (Spaces)"}
        description="Spaces are notebooks inside this workspace and never consume your 8 note pins."
      >
        {spaces.length === 0 ? (
          <EmptyNotebooks workspaceName={workspace.name} />
        ) : (
          <>
            <ul
              data-slot="pad-notebooks-grid"
              className={cn(
                "grid items-stretch gap-3 max-wide:gap-2.5",
                direction === "a"
                  ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                  : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
              )}
            >
              {visibleSpaces.map((space) => {
                const { cover, paper } = styleOf(space);
                return direction === "a" ? (
                  <NotebookCardA key={space.id} space={space} cover={cover} paper={paper} />
                ) : (
                  <NotebookCardB
                    key={space.id}
                    space={space}
                    cover={cover}
                    paper={paper}
                    editing={editingSpaceId === space.id}
                    onToggleEdit={() =>
                      setEditingSpaceId((prev) => (prev === space.id ? null : space.id))
                    }
                    onStyleChange={(next) =>
                      setSpaceStyles((prev) => ({ ...prev, [space.id]: next }))
                    }
                  />
                );
              })}
            </ul>
            {spaces.length > 4 && (
              <ShowAll
                all={`Show all ${spaces.length} notebooks`}
                fewer="Show fewer"
                className="-ml-2 self-start"
                open={showAllSpaces}
                onOpenChange={setShowAllSpaces}
              />
            )}
          </>
        )}
      </PageSection>

      {direction === "a" && (
        <PinnedSection
          direction={direction}
          pins={wsPins}
          onUnpin={(id) => setPins((prev) => prev.filter((p) => p.id !== id))}
          onTestLimit={() => tryPin("May bank reconciliation notes")}
        />
      )}

      <HomeFooterSections direction={direction} views={views} recent={recent} onPin={tryPin} />
    </Page>
  );
}

export function HomeNotebooksAPrototype(props: PrototypeProps) {
  return <HomeNotebooks direction="a" {...props} />;
}

export function HomeNotebooksBPrototype(props: PrototypeProps) {
  return <HomeNotebooks direction="b" {...props} />;
}
