import { KanbanIcon, LayoutGridIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Select } from "@/shared/ui/components/controls/select";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import {
  CARD_SPACES,
  CardTile,
  type IndexCard,
  INITIAL_CARDS,
  STATUS_COLUMNS,
} from "./index-cards-parts";
import type { PrototypeProps } from "./starter";

type ViewMode = "board" | "spread";
type GroupAxis = "status" | "space";

export function IndexCardsPrototype({ bare = false, state = "board" }: PrototypeProps) {
  const isEmpty = state === "empty";
  const seq = useRef(1);
  const [mode, setMode] = useState<ViewMode>(state === "spread" ? "spread" : "board");
  const [groupBy, setGroupBy] = useState<GroupAxis>("status");
  const [cards, setCards] = useState<IndexCard[]>(isEmpty ? [] : INITIAL_CARDS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_CARDS[0]!.id);

  const groups =
    groupBy === "status"
      ? STATUS_COLUMNS.map((col) => ({
          key: col.key,
          label: col.label,
          wip: col.wip,
          items: cards.filter((c) => c.status === col.key),
        }))
      : CARD_SPACES.map((space) => ({
          key: space,
          label: space,
          wip: undefined,
          items: cards.filter((c) => c.space === space),
        }));

  const moveCardGroup = (id: string, delta: -1 | 1) => {
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== id) return card;
        if (groupBy === "status") {
          const idx = STATUS_COLUMNS.findIndex((c) => c.key === card.status);
          const next = STATUS_COLUMNS[idx + delta];
          if (!next) return card;
          toast(`Moved “${card.title}” → ${next.label}`);
          return { ...card, status: next.key };
        }
        const idx = CARD_SPACES.indexOf(card.space);
        const next = CARD_SPACES[idx + delta];
        if (!next) return card;
        toast(`Moved “${card.title}” → ${next}`);
        return { ...card, space: next };
      }),
    );
  };

  const reorderCard = (id: string, delta: -1 | 1) => {
    setCards((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved!);
      return copy;
    });
  };

  const addCard = () => {
    const next: IndexCard = {
      id: `ic-${seq.current++}`,
      title: `New index card #${cards.length + 1}`,
      summary: "One focused idea, task, or reference with structured properties on its top strip.",
      status: "todo",
      space: "Autumn Release",
      tone: "amber",
      tags: ["idea"],
      author: "You",
    };
    setCards((prev) => [next, ...prev]);
    setSelectedId(next.id);
    toast.success("Added card to To do");
  };

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Index cards"
          actions={[
            { value: "new", label: "New card", short: "New", icon: <PlusIcon />, primary: true },
          ]}
          onAction={addCard}
        />
      }
      toolbar={
        <PageToolbar aria-label="Index card layout">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented<ViewMode> aria-label="Card layout" value={mode} onValueChange={setMode}>
                <SegmentedItem value="board">
                  <KanbanIcon aria-hidden="true" className="mr-1 inline size-3.5" />
                  Board
                </SegmentedItem>
                <SegmentedItem value="spread">
                  <LayoutGridIcon aria-hidden="true" className="mr-1 inline size-3.5" />
                  Spread
                </SegmentedItem>
              </Segmented>
              {mode === "board" && (
                <Select
                  label="Group by"
                  value={groupBy}
                  options={[
                    { value: "status", label: "Group: Status" },
                    { value: "space", label: "Group: Space" },
                  ]}
                  onValueChange={(next) => setGroupBy(next as GroupAxis)}
                />
              )}
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {cards.length} index cards
            </span>
          </div>
        </PageToolbar>
      }
    >
      <p className="rounded-lg border border-border bg-card px-3.5 py-2.5 text-caption text-muted-foreground">
        Grouping & moving between columns works with today’s tags. Manual order inside a spread or
        column is new — would need a lightweight position field in #198.
      </p>

      {cards.length === 0 ? (
        <div className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-border bg-card p-6 text-center">
          <ListMessage className="p-0">No index cards yet.</ListMessage>
          <Button variant="outline" size="sm" onClick={addCard}>
            <PlusIcon />
            Add first card
          </Button>
        </div>
      ) : mode === "spread" ? (
        <PageSection id="card-spread" title="Card spread">
          <ul className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card, index) => (
              <CardTile
                key={card.id}
                card={card}
                selected={selectedId === card.id}
                onSelect={() => setSelectedId(card.id)}
                canMovePrev={index > 0}
                canMoveNext={index < cards.length - 1}
                onMovePrev={() => reorderCard(card.id, -1)}
                onMoveNext={() => reorderCard(card.id, 1)}
                reorderMode
              />
            ))}
          </ul>
        </PageSection>
      ) : (
        <div
          data-slot="pad-index-board"
          className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-4"
        >
          {groups.map((col, colIndex) => {
            const overWip = col.wip !== undefined && col.items.length > col.wip;
            return (
              <section
                key={col.key}
                aria-label={col.label}
                className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border bg-muted/45 p-2.5"
              >
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="truncate text-sm font-semibold">{col.label}</h2>
                  <Badge variant={overWip ? "destructive" : "secondary"}>
                    {col.items.length}
                    {col.wip !== undefined ? ` / ${col.wip}` : ""}
                  </Badge>
                </div>
                {col.items.length === 0 ? (
                  <p className="px-1 py-4 text-center text-caption text-muted-foreground">
                    Nothing here
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {col.items.map((card) => (
                      <CardTile
                        key={card.id}
                        card={card}
                        selected={selectedId === card.id}
                        onSelect={() => setSelectedId(card.id)}
                        canMovePrev={colIndex > 0}
                        canMoveNext={colIndex < groups.length - 1}
                        onMovePrev={() => moveCardGroup(card.id, -1)}
                        onMoveNext={() => moveCardGroup(card.id, 1)}
                      />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}
