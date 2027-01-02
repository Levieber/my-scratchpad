import { ArrowUpRightIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { COVER_SPINE, STICKY_TINT } from "@/app/ui/components/dev/prototypes/stationery-tokens";
import { Button } from "@/shared/ui/components/controls/button";
import { Input } from "@/shared/ui/components/controls/text-input";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { cn } from "@/shared/ui/helpers/utils";

import type { StickySlip } from "./state";

export function StickySlipsSection({
  slips,
  mode,
  onAddSlip,
  onPeelSlip,
  onOpenNote,
}: {
  slips: readonly StickySlip[];
  mode: "slips" | "strip";
  onAddSlip: (text: string) => void;
  onPeelSlip: (id: string) => void;
  onOpenNote: (id: string) => void;
}) {
  const [newSlip, setNewSlip] = useState("");
  const submit = () => {
    if (!newSlip.trim()) return;
    onAddSlip(newSlip.trim());
    setNewSlip("");
  };

  return (
    <PageSection
      id="desk-slips"
      title={`Sticky slips (${slips.length})`}
      description="Loose, ephemeral reminders stuck to your desk — unmistakably separate from bound Notebooks, and never mixed into Table or Board."
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Quick sticky slip"
          className="min-w-44 flex-1 bg-card"
          value={newSlip}
          onValueChange={setNewSlip}
          placeholder="Stick a quick 1-line reminder to your desk…"
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />
        <Button variant="outline" disabled={!newSlip.trim()} onClick={submit}>
          <PlusIcon />
          Stick slip
        </Button>
      </div>
      {slips.length === 0 ? (
        <ListMessage className="p-0">Desk is clear — no loose slips stuck right now.</ListMessage>
      ) : mode === "strip" ? (
        <ul className="flex flex-col gap-1.5">
          {slips.map((sl) => (
            <li
              key={sl.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-md border border-l-4 px-3 py-2 text-sm",
                STICKY_TINT[sl.tone],
                COVER_SPINE[sl.tone],
              )}
            >
              <span className="min-w-0 flex-1 wrap-anywhere">{sl.text}</span>
              <div className="flex items-center gap-1">
                {sl.linkedNoteId && (
                  <Button size="sm" variant="ghost" onClick={() => onOpenNote(sl.linkedNoteId!)}>
                    Open
                    <ArrowUpRightIcon />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Peel off slip: ${sl.text}`}
                  onClick={() => onPeelSlip(sl.id)}
                >
                  <Trash2Icon />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="flex flex-wrap gap-2.5">
          {slips.map((sl) => (
            <li
              key={sl.id}
              className={cn(
                "flex w-56 max-w-full flex-col justify-between gap-2 rounded-md border border-dashed p-3 text-sm shadow-xs max-wide:w-full",
                STICKY_TINT[sl.tone],
              )}
            >
              <p className="wrap-anywhere">{sl.text}</p>
              <div className="flex items-center justify-between gap-1 pt-1">
                {sl.linkedNoteId ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="-ml-2 px-2"
                    onClick={() => onOpenNote(sl.linkedNoteId!)}
                  >
                    Open note
                    <ArrowUpRightIcon />
                  </Button>
                ) : (
                  <span className="text-label text-muted-foreground">Loose slip</span>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="px-2"
                  aria-label={`Peel off slip: ${sl.text}`}
                  onClick={() => onPeelSlip(sl.id)}
                >
                  <Trash2Icon />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </PageSection>
  );
}
