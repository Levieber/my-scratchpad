import { ImageIcon } from "lucide-react";

import type { CardFieldPrefs } from "@/app/ui/components/dev/prototypes/reimagined-gallery-parts";
import { COVER_BAND, COVER_SPINE } from "@/app/ui/components/dev/prototypes/stationery-tokens";
import { Badge } from "@/shared/ui/components/content/badge";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { PageSection } from "@/shared/ui/components/frame/page";
import { cn } from "@/shared/ui/helpers/utils";

import type { FullNote } from "./state";

export function NoteCardItem({
  note,
  prefs,
  masonry,
  onOpen,
}: {
  note: FullNote;
  prefs: CardFieldPrefs;
  masonry: boolean;
  onOpen: (id: string) => void;
}) {
  const chosenProps = prefs.props.filter((k) => note.props[k]);
  return (
    <ClickableCard
      className={cn(
        "min-w-0 overflow-hidden border-l-4 p-0",
        COVER_SPINE[note.tone],
        masonry && "mb-3 break-inside-avoid",
      )}
    >
      {prefs.showVisual && note.visual && (
        <div
          className={cn(
            "flex flex-col gap-0.5 border-b px-3 py-2.5 text-xs",
            COVER_BAND[note.tone],
          )}
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <ImageIcon aria-hidden="true" className="size-3.5" />
            {note.visual.label}
          </span>
          <span className="opacity-85">{note.visual.caption}</span>
        </div>
      )}
      <div className={cn("flex flex-1 flex-col gap-2", prefs.compact ? "p-2.5" : "p-3.5")}>
        {prefs.showSpace && (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-medium">{note.space}</span>
            <span className="flex-none font-mono text-label uppercase">{note.status}</span>
          </div>
        )}
        <CoverButton onClick={() => onOpen(note.id)}>
          <span className="text-sm">{note.title}</span>
        </CoverButton>
        {prefs.showPreview && (
          <p
            className={cn(
              "text-caption text-muted-foreground wrap-anywhere",
              !masonry && "line-clamp-3",
            )}
          >
            {note.body.replace(/[#`*[\]]/g, "")}
          </p>
        )}
        {prefs.showChecklist && note.checklist && (
          <div className="flex flex-col gap-1 rounded-md bg-muted/50 px-2.5 py-2 text-xs">
            <span className="font-medium text-muted-foreground tabular-nums">
              {note.checklist.done}/{note.checklist.total} done
            </span>
            {masonry && (
              <ul className="flex flex-col gap-0.5 font-mono text-label text-muted-foreground">
                {note.checklist.lines.map((l) => (
                  <li key={l} className="truncate">
                    {l}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {chosenProps.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {chosenProps.map((k) => (
              <Badge key={k} variant="outline" className="font-mono text-label">
                {k}: {note.props[k]}
              </Badge>
            ))}
          </div>
        )}
        {(prefs.showTags || prefs.showAuthor) && (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 border-t border-border pt-2 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-1">
              {prefs.showTags &&
                note.tags.slice(0, 3).map((tag) => (
                  <MetaBadge key={tag} variant="muted">
                    #{tag}
                  </MetaBadge>
                ))}
              {prefs.showAuthor && note.author !== "You" && (
                <MetaBadge variant="secondary">{note.author}</MetaBadge>
              )}
            </div>
            <span className="flex-none tabular-nums">{note.updated}</span>
          </div>
        )}
      </div>
    </ClickableCard>
  );
}

export function ListLayoutView({
  notes,
  prefs,
  onOpen,
}: {
  notes: readonly FullNote[];
  prefs: CardFieldPrefs;
  onOpen: (id: string) => void;
}) {
  const groups = (["Today", "Earlier this week", "Older"] as const)
    .map((label) => ({ label, items: notes.filter((n) => n.ageGroup === label) }))
    .filter((g) => g.items.length > 0);
  return (
    <div className="flex flex-col gap-5">
      {groups.map((g) => (
        <PageSection key={g.label} title={g.label}>
          <ul className="flex flex-col gap-1">
            {g.items.map((n) => (
              <Row
                key={n.id}
                className="relative flex flex-wrap items-center justify-between gap-2 p-2.5"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <CoverButton onClick={() => onOpen(n.id)}>
                    <span className="line-clamp-1">{n.title}</span>
                  </CoverButton>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {prefs.showSpace && <MetaBadge variant="muted">{n.space}</MetaBadge>}
                    {prefs.showAuthor && n.author !== "You" && (
                      <MetaBadge variant="secondary">{n.author}</MetaBadge>
                    )}
                    {prefs.props.map((k) =>
                      n.props[k] ? (
                        <span key={k} className="font-mono text-label">
                          {k}:{n.props[k]}
                        </span>
                      ) : null,
                    )}
                  </div>
                </div>
                <span className="flex-none text-xs text-muted-foreground tabular-nums">
                  {n.updated}
                </span>
              </Row>
            ))}
          </ul>
        </PageSection>
      ))}
    </div>
  );
}
