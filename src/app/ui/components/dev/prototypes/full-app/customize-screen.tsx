import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";

import type { DeskWidgetId } from "@/app/ui/components/dev/prototypes/reimagined-data";
import { Button } from "@/shared/ui/components/controls/button";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/components/controls/tabs";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";

import { CustomizeEditorTab } from "./customize-editor-tab";
import type { AppCustomization, RailPolicy } from "./state";

export function CustomizeScreen({
  custom,
  onChange,
}: {
  custom: AppCustomization;
  onChange: (patch: Partial<AppCustomization>) => void;
}) {
  const toggleWidget = (id: DeskWidgetId, enabled: boolean) =>
    onChange({
      homeWidgets: custom.homeWidgets.map((w) => (w.id === id ? { ...w, enabled } : w)),
    });

  const moveWidget = (id: DeskWidgetId, delta: -1 | 1) => {
    const idx = custom.homeWidgets.findIndex((w) => w.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= custom.homeWidgets.length) return;
    const copy = [...custom.homeWidgets];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved!);
    onChange({ homeWidgets: copy });
  };

  return (
    <Page width="list" header={<PageHeader leading={<RailToggle />} title="Customize app" />}>
      <p className="text-caption text-muted-foreground">
        Synced per workspace & person in #198 — extends customization across Home, the workspace
        rail, and the note editor.
      </p>

      <Tabs defaultValue="home" className="gap-4">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="home">Home (Desk)</TabsTrigger>
          <TabsTrigger value="rail">Rail & Shell</TabsTrigger>
          <TabsTrigger value="editor">Note Editor</TabsTrigger>
        </TabsList>

        <TabsContent value="home" className="flex flex-col gap-5">
          <PageSection id="cust-widgets" title="Desk sections & order">
            <ul className="flex flex-col gap-1.5">
              {custom.homeWidgets.map((w, idx) => (
                <li
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2"
                >
                  <Checkbox
                    value={w.enabled}
                    onValueChange={(v) => toggleWidget(w.id, v)}
                    label={w.label}
                    fieldClassName="min-w-0 flex-1"
                  />
                  <div className="flex items-center gap-0.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="px-1.5"
                      disabled={idx === 0}
                      aria-label={`Move ${w.label} up`}
                      onClick={() => moveWidget(w.id, -1)}
                    >
                      <ArrowUpIcon />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="px-1.5"
                      disabled={idx === custom.homeWidgets.length - 1}
                      aria-label={`Move ${w.label} down`}
                      onClick={() => moveWidget(w.id, 1)}
                    >
                      <ArrowDownIcon />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </PageSection>

          <PageSection id="cust-slips" title="Sticky slips vs. Notebook fields">
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Sticky slips:</span>
                <Segmented<"slips" | "strip">
                  aria-label="Sticky slips look"
                  value={custom.stickiesMode}
                  onValueChange={(stickiesMode) => onChange({ stickiesMode })}
                >
                  <SegmentedItem value="slips">Loose paper slips</SegmentedItem>
                  <SegmentedItem value="strip">Compact list strip</SegmentedItem>
                </Segmented>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-3">
                <Checkbox
                  value={custom.notebookDisplay.showMetric}
                  onValueChange={(showMetric) =>
                    onChange({ notebookDisplay: { ...custom.notebookDisplay, showMetric } })
                  }
                  label="Notebook live metric"
                />
                <Checkbox
                  value={custom.notebookDisplay.showChecklist}
                  onValueChange={(showChecklist) =>
                    onChange({ notebookDisplay: { ...custom.notebookDisplay, showChecklist } })
                  }
                  label="Checklist progress"
                />
                <Checkbox
                  value={custom.notebookDisplay.showAgent}
                  onValueChange={(showAgent) =>
                    onChange({ notebookDisplay: { ...custom.notebookDisplay, showAgent } })
                  }
                  label="Agent edits badge"
                />
                <Checkbox
                  value={custom.notebookDisplay.showPaper}
                  onValueChange={(showPaper) =>
                    onChange({ notebookDisplay: { ...custom.notebookDisplay, showPaper } })
                  }
                  label="Paper style tag"
                />
              </div>
            </div>
          </PageSection>
        </TabsContent>

        <TabsContent value="rail" className="flex flex-col gap-4">
          <PageSection
            id="cust-rail"
            title="Workspace rail behavior per layout"
            description="Try Auto-focus, then open Table, Board, or any Note to see the rail fold out of the way automatically."
          >
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5">
              <Segmented<RailPolicy>
                aria-label="Rail policy"
                value={custom.railPolicy}
                onValueChange={(railPolicy) => onChange({ railPolicy })}
              >
                <SegmentedItem value="always">Keep rail open (manual fold)</SegmentedItem>
                <SegmentedItem value="auto-focus">Auto-fold on Table, Board & Editor</SegmentedItem>
              </Segmented>
              <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-3">
                <Checkbox
                  value={custom.railShowPad}
                  onValueChange={(railShowPad) => onChange({ railShowPad })}
                  label="Show Waiter’s pad in rail"
                />
                <Checkbox
                  value={custom.railShowViews}
                  onValueChange={(railShowViews) => onChange({ railShowViews })}
                  label="Show Views list"
                />
                <Checkbox
                  value={custom.railShowNotebooks}
                  onValueChange={(railShowNotebooks) => onChange({ railShowNotebooks })}
                  label="Show Notebooks list"
                />
              </div>
            </div>
          </PageSection>
        </TabsContent>

        <TabsContent value="editor">
          <CustomizeEditorTab custom={custom} onChange={onChange} />
        </TabsContent>
      </Tabs>
    </Page>
  );
}
