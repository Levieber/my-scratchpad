import { ArrowUpRightIcon, SendIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  BRL,
  entryInBrl,
  type LedgerEntry,
} from "@/app/ui/components/dev/prototypes/finances-data";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { Button } from "@/shared/ui/components/controls/button";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { Input } from "@/shared/ui/components/controls/text-input";
import { cn } from "@/shared/ui/helpers/utils";

import { FONT_CLASS, PAPER_BG } from "./editor-toolbar";
import type { AppCustomization, FullNote } from "./state";

export function EditorReadPane({
  note,
  ledger,
  custom,
  onToggleLineCheck,
  onOpenByTitle,
  onOpenFinances,
  onAppendLog,
}: {
  note: FullNote;
  ledger: readonly LedgerEntry[];
  custom: AppCustomization;
  onToggleLineCheck: (lineIndex: number) => void;
  onOpenByTitle: (title: string) => void;
  onOpenFinances: () => void;
  onAppendLog: (line: string) => void;
}) {
  const [logAppend, setLogAppend] = useState("");
  const balance = ledger.reduce((s, e) => s + entryInBrl(e, 5.4), 0);
  const submitLog = () => {
    if (!logAppend.trim()) return;
    onAppendLog(logAppend.trim());
    setLogAppend("");
    toast.success("Appended timestamped line");
  };

  return (
    <div
      className={cn("flex flex-col gap-2.5 p-4 text-sm leading-7", FONT_CLASS[custom.editorFont])}
      style={PAPER_BG[custom.editorPaper]}
    >
      {note.body.split("\n").map((line, idx) => {
        if (line.startsWith("- [ ] ") || line.startsWith("- [x] ")) {
          const checked = line.startsWith("- [x] ");
          return (
            <Checkbox
              key={`${idx}-${line}`}
              value={checked}
              onValueChange={() => onToggleLineCheck(idx)}
              label={
                <span className={checked ? "line-through text-muted-foreground" : undefined}>
                  {line.slice(6)}
                </span>
              }
            />
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h2 key={idx} className="text-base font-semibold">
              {line.slice(3)}
            </h2>
          );
        }
        const links = [...line.matchAll(/\[\[([^\]]+)\]\]/g)];
        if (links.length > 0) {
          return (
            <div key={idx} className="flex flex-wrap items-center gap-1.5">
              <span>Links:</span>
              {links.map(([, target = ""]) => (
                <ChipButton key={target} onClick={() => onOpenByTitle(target)}>
                  {target}
                  <ArrowUpRightIcon aria-hidden="true" className="size-3" />
                </ChipButton>
              ))}
            </div>
          );
        }
        return line ? (
          <p key={idx} className="wrap-anywhere">
            {line}
          </p>
        ) : (
          <div key={idx} className="h-1" />
        );
      })}

      {note.kind === "dashboard" && (
        <div className="grid grid-cols-1 gap-2 rounded-md border border-border bg-background p-3 sm:grid-cols-3">
          <div>
            <p className="text-label text-muted-foreground uppercase">Live balance</p>
            <p className="font-mono text-base font-bold text-success tabular-nums">
              {BRL.format(balance)}
            </p>
          </div>
          <div>
            <p className="text-label text-muted-foreground uppercase">Entries</p>
            <p className="font-mono text-base font-semibold tabular-nums">{ledger.length}</p>
          </div>
          <div className="flex items-end">
            <Button size="sm" variant="outline" onClick={onOpenFinances}>
              Open Money ledger
              <ArrowUpRightIcon />
            </Button>
          </div>
        </div>
      )}

      {note.kind === "log" && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
          <Input
            aria-label="Append log line"
            className="min-w-44 flex-1 bg-card"
            value={logAppend}
            onValueChange={setLogAppend}
            placeholder="Append timestamped line to this log…"
            onKeyDown={(e) => {
              if (e.key === "Enter") submitLog();
            }}
          />
          <Button size="sm" onClick={submitLog} disabled={!logAppend.trim()}>
            <SendIcon />
            Append
          </Button>
        </div>
      )}
    </div>
  );
}
