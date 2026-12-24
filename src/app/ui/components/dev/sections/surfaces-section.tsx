import { DownloadIcon, EllipsisIcon, FileTextIcon, FolderIcon } from "lucide-react";
import { useState } from "react";

import { ShowcaseCard } from "@/app/ui/components/dev/workbench-frame";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { PageSection } from "@/shared/ui/components/frame/page";
import { RailBranch, RailMore, RailNote } from "@/shared/ui/components/frame/rail-branch";
import { RailGroup } from "@/shared/ui/components/frame/rail-group";
import { RailButton, RailItem } from "@/shared/ui/components/frame/rail-item";
import { FailedNotice } from "@/shared/ui/components/messages/failed-notice";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { OfflineNotice } from "@/shared/ui/components/messages/offline-notice";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  RowMenuButton,
} from "@/shared/ui/components/overlays/menu";

const TOKENS = [
  { name: "background", swatch: "bg-background border-border" },
  { name: "rail", swatch: "bg-rail border-border" },
  { name: "card", swatch: "bg-card border-border" },
  { name: "muted", swatch: "bg-muted border-border" },
  { name: "primary", swatch: "bg-primary border-primary" },
  { name: "accent", swatch: "bg-accent border-border" },
  { name: "destructive", swatch: "bg-destructive border-destructive" },
  { name: "success", swatch: "bg-success border-success" },
] as const;

export function SurfacesSection() {
  const [selectedRow, setSelectedRow] = useState("framed-current");
  const [selectedCard, setSelectedCard] = useState("c2");
  const [groupOpen, setGroupOpen] = useState(true);

  return (
    <PageSection
      id="surfaces"
      title="Surfaces, lists & frame"
      description="Rows, clickable cards, section labels, empty/loading/error messages, rail hierarchy, and Warm Notebook tokens."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ShowcaseCard title="Row" note="default, current, framed, framed + current">
          <div className="flex flex-col gap-1.5">
            {[
              { id: "plain", label: "Default list row", framed: false },
              { id: "plain-current", label: "Current list row", framed: false },
              { id: "framed", label: "Framed page row", framed: true },
              { id: "framed-current", label: "Current framed row", framed: true },
            ].map((item) => (
              <Row
                key={item.id}
                framed={item.framed}
                current={selectedRow === item.id || item.id === "plain-current"}
                className="relative flex items-center gap-2 p-2.5"
              >
                <CoverButton onClick={() => setSelectedRow(item.id)}>{item.label}</CoverButton>
                <MetaBadge variant="muted">#sample</MetaBadge>
                <Menu>
                  <MenuTrigger
                    render={
                      <RowMenuButton
                        size="icon-sm"
                        className="relative z-10"
                        aria-label={`Options for ${item.label}`}
                      />
                    }
                  >
                    <EllipsisIcon />
                  </MenuTrigger>
                  <MenuContent align="end">
                    <MenuItem value="open">Open</MenuItem>
                  </MenuContent>
                </Menu>
              </Row>
            ))}
          </div>
        </ShowcaseCard>

        <ShowcaseCard title="ClickableCard & CoverButton" note="equal height, current state">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              {
                id: "c1",
                title: "Morning checklist",
                preview: "Review pull requests and update the release notes.",
                meta: "2m ago",
              },
              {
                id: "c2",
                title: "Design tokens",
                preview: "Warm linen paper and terracotta ink in light, warm charcoal in dark.",
                meta: "1h ago",
              },
            ].map((card) => (
              <ClickableCard key={card.id} current={selectedCard === card.id} className="gap-2 p-3">
                <CoverButton onClick={() => setSelectedCard(card.id)}>{card.title}</CoverButton>
                <p className="text-caption text-muted-foreground">{card.preview}</p>
                <div className="mt-auto flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                  <MetaBadge variant="secondary">claude-code</MetaBadge>
                  <span className="tabular-nums">{card.meta}</span>
                </div>
              </ClickableCard>
            ))}
          </div>
        </ShowcaseCard>

        <ShowcaseCard title="SectionLabel & ListMessage" note="empty, loading, error states">
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-2">
            <SectionLabel render={<p />} className="px-2.5 pt-1">
              Empty & status messages
            </SectionLabel>
            <ListMessage>No matches.</ListMessage>
            <Loading />
            {(["rows", "table", "cards", "chips", "rail", "lines", "figure"] as const).map(
              (shape) => (
                <Loading key={shape} shape={shape} />
              ),
            )}
            <OfflineNotice />
            <FailedNotice />
            <ListMessage className="text-destructive">
              Couldn&apos;t load notes. Check your connection and try again.
            </ListMessage>
          </div>
        </ShowcaseCard>

        <ShowcaseCard title="Rail tree & tokens" note="RailGroup, RailBranch, RailMore, palette">
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-rail p-2">
            <RailGroup label="Not read yet" count={undefined} open onOpenChange={() => {}}>
              <Loading className="px-2 py-1" />
            </RailGroup>
            <RailGroup label="Sample pages" count={3} open={groupOpen} onOpenChange={setGroupOpen}>
              <RailItem
                href="#surfaces"
                icon={<FolderIcon />}
                count={12}
                current
                onNavigate={() => {}}
              >
                Engineering
              </RailItem>
              <RailBranch>
                <RailItem href="#surfaces" icon={<FileTextIcon />} onNavigate={() => {}}>
                  Architecture notes
                </RailItem>
                <RailMore href="#surfaces" onNavigate={() => {}}>
                  View all 12 in Engineering
                </RailMore>
              </RailBranch>
              <RailNote>Only the latest are shown.</RailNote>
              <RailButton icon={<DownloadIcon />} onClick={() => {}}>
                Export preview
              </RailButton>
            </RailGroup>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TOKENS.map((t) => (
              <div
                key={t.name}
                className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5"
              >
                <span aria-hidden className={`size-4 flex-none rounded-sm border ${t.swatch}`} />
                <span className="min-w-0 truncate font-mono text-xs">{t.name}</span>
              </div>
            ))}
          </div>
        </ShowcaseCard>
      </div>
    </PageSection>
  );
}
