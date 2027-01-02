import { FolderInputIcon, PinIcon, ScrollTextIcon, Trash2Icon } from "lucide-react";

import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Select } from "@/shared/ui/components/controls/select";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

export type TornSheet = { id: string; text: string; tornAt: string; hintTag?: string };

export const INITIAL_PILE: TornSheet[] = [
  {
    id: "sh-1",
    text: "Call hardware store before 17:00 — matte brass drawer pulls, 128mm spacing.",
    tornAt: "14:12",
    hintTag: "todo",
  },
  {
    id: "sh-2",
    text: "R$ 38,50 lunch near train station #food #checking",
    tornAt: "12:48",
    hintTag: "money",
  },
  {
    id: "sh-3",
    text: "Idea: keep recurring bills on a separate status board so cleared rows stay quiet.",
    tornAt: "Yesterday",
    hintTag: "idea",
  },
  {
    id: "sh-4",
    text: "Follow up on very long contractor quote comparison spreadsheet before signing off on the kitchen cabinet delivery date next week.",
    tornAt: "2d ago",
  },
];

export const PAD_SPACES = ["Money", "Autumn Release", "Reading & Ideas", "Balcony Garden"] as const;
export const LOG_NOTES = [
  "Daily Activity Log",
  "Autumn Release Log",
  "Money Reconciliation Log",
] as const;

export function TornPileSection({
  pile,
  fileSpace,
  logTarget,
  onFileSpaceChange,
  onFile,
  onTrash,
}: {
  pile: readonly TornSheet[];
  fileSpace: string;
  logTarget: string;
  onFileSpaceChange: (space: string) => void;
  onFile: (sheet: TornSheet, where: string) => void;
  onTrash: (sheet: TornSheet) => void;
}) {
  return (
    <PageSection id="torn-pile" title={`Torn pile (${pile.length} waiting)`}>
      {pile.length === 0 ? (
        <ListMessage className="p-0">
          Pile is clear. Every torn sheet has been filed or thrown away.
        </ListMessage>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Quick-file Space:</span>
            <Select
              label="Quick-file Space"
              value={fileSpace}
              options={PAD_SPACES.map((s) => ({ value: s, label: s }))}
              onValueChange={onFileSpaceChange}
            />
          </div>
          <ul className="flex flex-col gap-2.5">
            {pile.map((sheet) => (
              <li
                key={sheet.id}
                className="flex flex-col gap-2 rounded-lg border border-border border-t-2 border-t-primary/40 bg-card p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 text-sm whitespace-pre-wrap wrap-anywhere">
                    {sheet.text}
                  </p>
                  <span className="flex-none text-xs text-muted-foreground tabular-nums">
                    {sheet.tornAt}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                  <div>
                    {sheet.hintTag && <MetaBadge variant="muted">#{sheet.hintTag}</MetaBadge>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => onFile(sheet, fileSpace)}>
                      <FolderInputIcon />
                      File to {fileSpace}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => onFile(sheet, logTarget)}>
                      <ScrollTextIcon />
                      Append to log
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => onFile(sheet, "Pins")}>
                      <PinIcon />
                      Pin
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => onTrash(sheet)}>
                      <Trash2Icon />
                      Throw away
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PageSection>
  );
}
