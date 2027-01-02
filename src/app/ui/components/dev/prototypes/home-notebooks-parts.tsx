import { BotIcon, CheckIcon, PinIcon, PinOffIcon } from "lucide-react";
import { toast } from "sonner";

import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { Button } from "@/shared/ui/components/controls/button";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { cn } from "@/shared/ui/helpers/utils";

import type { SamplePin } from "./stationery-pins-data";
import { COVER_SPINE, MAX_PINS, STICKY_TINT } from "./stationery-tokens";

export function AgentStrip({
  count,
  workspaceName,
  onMarkReviewed,
}: {
  count: number;
  workspaceName: string;
  onMarkReviewed: () => void;
}) {
  return (
    <div
      data-slot="pad-home-agent-strip"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5"
    >
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <BotIcon aria-hidden="true" className="size-4 flex-none text-primary" />
        <span className="min-w-0 wrap-anywhere">
          <strong>{count} unreviewed agent changes</strong>{" "}
          <span className="text-muted-foreground">in {workspaceName}</span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="outline" onClick={() => toast("Opens Activity logbook")}>
          Review changes
        </Button>
        <Button size="sm" variant="ghost" onClick={onMarkReviewed}>
          <CheckIcon />
          Mark reviewed
        </Button>
      </div>
    </div>
  );
}

export function PinReplacePanel({
  title,
  pins,
  onReplace,
  onCancel,
}: {
  title: string;
  pins: readonly SamplePin[];
  onReplace: (id: string) => void;
  onCancel: () => void;
}) {
  return (
    <div
      data-slot="pad-pin-replace"
      className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning/8 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          All {MAX_PINS} pins are in use — pick one to replace with “{title}”
        </p>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {pins.map((pin) => (
          <Button
            key={pin.id}
            variant="outline"
            size="sm"
            className="h-auto justify-between gap-2 bg-card py-1.5 text-left"
            onClick={() => onReplace(pin.id)}
          >
            <span className="min-w-0 truncate">{pin.title}</span>
            <span className="flex-none text-xs text-muted-foreground">Replace</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

export function PinnedSection({
  direction,
  pins,
  onUnpin,
  onTestLimit,
}: {
  direction: "a" | "b";
  pins: readonly SamplePin[];
  onUnpin: (id: string) => void;
  onTestLimit: () => void;
}) {
  return (
    <PageSection
      id={`pins-${direction}`}
      title={
        direction === "a"
          ? `Pinned notes (${pins.length} of ${MAX_PINS})`
          : `Sticky blotter (${pins.length} of ${MAX_PINS})`
      }
      description="Short-term reminders and active notes, separate from Notebooks."
    >
      {pins.length === 0 ? (
        <ListMessage className="p-0">No pinned notes yet.</ListMessage>
      ) : (
        <div className="flex flex-col gap-2.5">
          <ul className="grid grid-cols-1 items-stretch gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {pins.map((pin) => (
              <ClickableCard
                key={pin.id}
                render={<li />}
                className={cn(
                  "min-w-0 gap-1.5 p-3",
                  direction === "b"
                    ? cn("border-t-4 shadow-xs", STICKY_TINT[pin.tint])
                    : cn("border-l-2", COVER_SPINE[pin.tint]),
                )}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <CoverButton onClick={() => toast(`Opens pinned note “${pin.title}”`)}>
                    <span className="line-clamp-2 text-sm">{pin.title}</span>
                  </CoverButton>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="relative z-10 flex-none px-2"
                    aria-label={`Unpin ${pin.title}`}
                    onClick={() => onUnpin(pin.id)}
                  >
                    <PinOffIcon />
                  </Button>
                </div>
                <p className="line-clamp-2 text-caption text-muted-foreground wrap-anywhere">
                  {pin.excerpt}
                </p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-1.5 text-xs text-muted-foreground">
                  <span className="truncate">{pin.space ?? "Loose note"}</span>
                  <span className="flex-none tabular-nums">{pin.updated}</span>
                </div>
              </ClickableCard>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={onTestLimit}>
              <PinIcon />
              {pins.length >= MAX_PINS ? "Try pinning a 9th note (full)" : "Pin another note"}
            </Button>
            <span className="text-xs text-muted-foreground">
              {pins.length >= MAX_PINS
                ? "Full: pinning offers to swap an existing pin."
                : `${MAX_PINS - pins.length} slots open.`}
            </span>
          </div>
        </div>
      )}
    </PageSection>
  );
}
