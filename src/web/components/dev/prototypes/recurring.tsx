import {
  ArrowLeftIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  RepeatIcon,
  SlidersHorizontalIcon,
  TagIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/web/components/shell/button";
import { DateField } from "@/web/components/shell/date-field";
import { DialogHeader, DialogTitle } from "@/web/components/shell/dialog";
import { Drawer, DrawerContent } from "@/web/components/shell/drawer";
import { IconButton } from "@/web/components/shell/icon-button";
import { GUTTER, WIDTH } from "@/web/components/shell/page";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/shell/tabs";
import { Input } from "@/web/components/shell/text-input";
import { cn } from "@/web/lib/utils";

const PROPS = [
  ["every", "monthly"],
  ["next", "2026-04-01"],
  ["until", ""],
  ["tz", "america/sao_paulo"],
  ["into", "Finances"],
  ["amount", "-1800"],
] as const;

/**
 * Prototype for recurring notes, drawn as the note page is (editor.tsx): the schedule is ordinary
 * properties in the Properties drawer, and a template that carries them gets one quiet line in
 * the sheet, under the tags row, with the two actions. Made-up data; removed with the real screen.
 */
export function RecurringPrototype() {
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState("Wed 1 Apr 2026");
  return (
    <main
      data-slot="pad-note"
      className={cn("flex h-dvh min-h-0 min-w-0 flex-col", GUTTER, WIDTH.wide)}
    >
      <header className="flex flex-col gap-1 pt-3.5 pb-2.5 max-wide:pt-2.5 max-wide:pb-2">
        <p className="truncate text-xs text-muted-foreground">Finances</p>
        <div className="flex items-center gap-1">
          <IconButton label="Back to list">
            <ArrowLeftIcon />
          </IconButton>
          <Input
            className="ml-1 h-9 min-w-0 flex-1 border-transparent bg-transparent px-1 text-title font-bold shadow-none max-wide:text-base dark:bg-transparent"
            aria-label="Title"
            defaultValue="Rent {{date}}"
          />
          <Button variant="ghost" className="text-caption text-muted-foreground max-wide:hidden">
            <HistoryIcon />
            History
          </Button>
          <IconButton label="More actions">
            <MoreHorizontalIcon />
          </IconButton>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col pt-1 pb-3">
        <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-border bg-card">
          <Tabs defaultValue="read" className="min-h-0 flex-1 gap-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-5 py-1.5 max-wide:px-3">
              <div className="flex min-w-0 flex-[1_1_8rem] items-center gap-1.5 max-wide:flex-[1_1_100%]">
                <TagIcon aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
                <Input
                  className="h-8 min-w-0 flex-1 border-transparent bg-transparent px-1 text-muted-foreground shadow-none dark:bg-transparent"
                  aria-label="Tags"
                  defaultValue="kind:template"
                />
              </div>
              <div className="max-wide:me-auto">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 flex-none gap-1.5 px-2.5"
                  aria-haspopup="dialog"
                  onClick={() => setOpen(true)}
                >
                  <SlidersHorizontalIcon aria-hidden="true" />
                  <span className="max-wide:sr-only">Properties</span>
                  <span className="text-muted-foreground tabular-nums">{PROPS.length}</span>
                </Button>
              </div>
              <TabsList>
                <TabsTrigger value="read">Read</TabsTrigger>
                <TabsTrigger value="write">Write</TabsTrigger>
              </TabsList>
            </div>
            {/* New: only on a template whose every: and next: read as a schedule. */}
            <div
              data-slot="pad-note-schedule"
              className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-muted/40 px-5 py-2 text-sm max-wide:px-3"
            >
              <RepeatIcon aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
              <span className="min-w-0 flex-[1_1_12rem]">
                Repeats <b className="font-semibold">monthly</b>, next note{" "}
                <b className="font-semibold">{next}</b>, under Finances
              </span>
              <span className="flex gap-2 max-wide:w-full">
                <Button
                  size="sm"
                  className="max-wide:flex-1"
                  onClick={() => toast("Made “Rent 2026-04-01” under Finances")}
                >
                  Create now
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="max-wide:flex-1"
                  onClick={() => setNext("Fri 1 May 2026")}
                >
                  Skip next
                </Button>
              </span>
            </div>
            <TabsContent value="read" className="min-h-0 flex-1 overflow-auto p-5 max-wide:p-3">
              <p>Pay on {"{{date}}"}</p>
            </TabsContent>
            <TabsContent value="write" className="p-5">
              <p>Pay on {"{{date}}"}</p>
            </TabsContent>
          </Tabs>
        </div>
      </div>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent aria-label="Properties">
          <DialogHeader className="border-b border-border p-4">
            <DialogTitle>Properties</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
            {PROPS.map(([name, value]) => (
              <div key={name} className="flex min-w-0 flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">{name}</span>
                  <IconButton label={`Remove ${name}`} size="icon-sm">
                    <XIcon />
                  </IconButton>
                </div>
                {name === "next" || name === "until" ? (
                  <DateField
                    label={name}
                    value={value}
                    onValueChange={() => {}}
                    className="w-full"
                  />
                ) : (
                  <Input aria-label={name} defaultValue={value} />
                )}
              </div>
            ))}
          </div>
        </DrawerContent>
      </Drawer>
    </main>
  );
}
