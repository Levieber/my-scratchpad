import { describe, expect, test } from "bun:test";

import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import {
  caretActiveId,
  caretFooterId,
  CaretList,
  caretOptionId,
} from "@/shared/ui/components/controls/caret-list";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import {
  MultiChoice,
  MultiChoiceItem,
  Segmented,
  SegmentedItem,
  SingleChoice,
  SingleChoiceItem,
} from "@/shared/ui/components/controls/choice";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/components/controls/combobox";
import { DateField } from "@/shared/ui/components/controls/date-field";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import {
  InputGroup,
  InputGroupSign,
  isNegativeText,
  toggleSign,
} from "@/shared/ui/components/controls/input-group";
import { FilterMultiSelect, MultiSelect } from "@/shared/ui/components/controls/multi-select";
import { FilterSelect, InputGroupSelect, Select } from "@/shared/ui/components/controls/select";
import { Switch } from "@/shared/ui/components/controls/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/components/controls/tabs";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { Toggle } from "@/shared/ui/components/controls/toggle";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailBranch, RailMore } from "@/shared/ui/components/frame/rail-branch";
import { RailGroup } from "@/shared/ui/components/frame/rail-group";
import { RailButton, RailItem } from "@/shared/ui/components/frame/rail-item";
import { RailToggle, Workspace, WorkspaceRail } from "@/shared/ui/components/frame/workspace-rail";
import { Toaster } from "@/shared/ui/components/messages/toaster";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/shared/ui/components/overlays/context-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/overlays/dialog";
import { Hint, TooltipProvider } from "@/shared/ui/components/overlays/hint";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@/shared/ui/components/overlays/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";

const slotsOf = (html: string) =>
  [...html.matchAll(/data-slot="([^"]+)"/g)].map(([, slot = ""]) => slot);

describe("design layer", () => {
  test("every role renders with pad- slots and the app's prop and state vocabulary", () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <Button destructive disabled>
          Delete
        </Button>
        <Button
          render={(props) => (
            <a {...props} href="/notes">
              Notes
            </a>
          )}
        />
        <IconButton label="Close" hint="Close panel" keys="Mod+W" destructive>
          <span>×</span>
        </IconButton>
        <Toggle value onValueChange={() => {}}>
          Pin
        </Toggle>
        <SingleChoice aria-label="View" value="a" defaultValue="a" onValueChange={() => {}}>
          <SingleChoiceItem value="a">A</SingleChoiceItem>
          <SingleChoiceItem value="b" disabled>
            B
          </SingleChoiceItem>
        </SingleChoice>
        <MultiChoice
          aria-label="Tags"
          orientation="vertical"
          value={["x"]}
          defaultValue={["x"]}
          onValueChange={() => {}}
        >
          <MultiChoiceItem value="x">X</MultiChoiceItem>
          <MultiChoiceItem value="y">Y</MultiChoiceItem>
        </MultiChoice>
        <Checkbox value defaultValue onValueChange={() => {}} label="Include history" />
        <Switch value defaultValue onValueChange={() => {}} label="Only unreviewed" />
        <Switch value={false} disabled aria-label="Disabled switch" />
        <FormField label="Name" hint="3-32 characters." error="Taken">
          <Input value="Draft" onValueChange={() => {}} />
        </FormField>
        <Textarea value="Body" onValueChange={() => {}} aria-label="Body" />
        <Tabs value="one" defaultValue="one" onValueChange={() => {}}>
          <TabsList>
            <TabsTrigger value="one">One</TabsTrigger>
            <TabsTrigger value="two">Two</TabsTrigger>
          </TabsList>
          <TabsContent value="one">Panel</TabsContent>
        </Tabs>
        <Menu onAction={() => {}}>
          <MenuTrigger>Actions</MenuTrigger>
          <MenuContent>
            <MenuItem value="pin">Pin</MenuItem>
            <MenuCheckboxItem value onValueChange={() => {}}>
              Reference
            </MenuCheckboxItem>
            <MenuSub>
              <MenuSubTrigger>Move</MenuSubTrigger>
              <MenuSubContent>
                <MenuRadioGroup value="a" onValueChange={() => {}}>
                  <MenuRadioItem value="a">A</MenuRadioItem>
                </MenuRadioGroup>
              </MenuSubContent>
            </MenuSub>
            <MenuSeparator />
            <MenuItem value="delete" destructive>
              Delete
            </MenuItem>
          </MenuContent>
        </Menu>
        <ContextMenu onAction={() => {}}>
          <ContextMenuTrigger>Right click</ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem value="pin">Pin</ContextMenuItem>
            <ContextMenuCheckboxItem value onValueChange={() => {}}>
              Reference
            </ContextMenuCheckboxItem>
            <ContextMenuSub>
              <ContextMenuSubTrigger>Move</ContextMenuSubTrigger>
              <ContextMenuSubContent>
                <ContextMenuRadioGroup value="a" onValueChange={() => {}}>
                  <ContextMenuRadioItem value="a">A</ContextMenuRadioItem>
                </ContextMenuRadioGroup>
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuSeparator />
            <ContextMenuItem value="delete" destructive>
              Delete
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        <Popover open={false} onOpenChange={() => {}}>
          <PopoverTrigger render={<Button />}>Filter</PopoverTrigger>
          <PopoverContent aria-label="Filter">Content</PopoverContent>
        </Popover>
        <Dialog open={false} onOpenChange={() => {}}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Title</DialogTitle>
              <DialogDescription>Description</DialogDescription>
            </DialogHeader>
            <DialogFooter />
          </DialogContent>
        </Dialog>
        <ConfirmDialog
          open={false}
          onOpenChange={() => {}}
          title="Delete?"
          description="Gone."
          confirmLabel="Delete"
          destructive
          onConfirm={() => {}}
        />
        <Combobox
          items={[{ label: "#tag", next: "#tag" }]}
          itemToStringValue={(item) => item.next}
          value=""
          open={false}
          onOpenChange={() => {}}
          onValueChange={() => {}}
        >
          <ComboboxInput aria-label="Search" />
          <ComboboxContent aria-label="Suggestions">
            <ComboboxList>
              {(item: { label: string; next: string }) => (
                <ComboboxItem key={item.next} value={item}>
                  {item.label}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        <Hint label="Explain">
          <Button>Info</Button>
        </Hint>
        <Badge render={<ins />}>Added</Badge>
        <Toaster />
      </TooltipProvider>,
    );

    const slots = slotsOf(html);
    expect(slots.length).toBeGreaterThan(10);
    expect(slots.filter((s) => !s.startsWith("pad-"))).toEqual([]);
    expect(html).toContain('data-slot="pad-button"');
    expect(html).toContain('data-slot="pad-toggle"');
    expect(html).toContain('data-slot="pad-choice-group"');
    expect(html).toContain('data-slot="pad-choice-item"');
    expect(html).toContain('data-slot="pad-checkbox"');
    expect(html).toContain('data-slot="pad-switch"');
    expect(html).toContain('data-slot="pad-field"');
    expect(html).toContain('data-slot="pad-field-description"');
    expect(html).toContain("3-32 characters.");
    expect(html).toContain('data-slot="pad-input"');
    expect(html).toContain('data-slot="pad-textarea"');
    expect(html).toContain('data-slot="pad-tabs"');
    expect(html).toContain('data-slot="pad-combobox-input"');
    expect(html).toContain('data-slot="pad-badge"');
    expect(html).toContain("data-checked");
    expect(html).toContain("data-pressed");
    expect(html).toContain("data-disabled");
    expect(html).toContain('data-orientation="vertical"');
    expect(html).toContain('data-orientation="horizontal"');
  });

  test("the workspace rail: navigation, uniform quiet counts, the current page marked", () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <Workspace>
          <WorkspaceRail
            header={<span>Scratchpad</span>}
            utilities={
              <>
                <RailItem href="/trash" icon={<span />} count={3}>
                  Trash
                </RailItem>
                <RailItem href="/settings" icon={<span />}>
                  Settings
                </RailItem>
              </>
            }
            footer={<span>online</span>}
          >
            <RailGroup>
              <RailItem href="/" icon={<span />} current>
                Home
              </RailItem>
            </RailGroup>
            <RailGroup label="Views" count={1} open onOpenChange={() => {}}>
              <RailItem href="/?view=tasks" icon={<span />} count={7}>
                Tasks
              </RailItem>
            </RailGroup>
          </WorkspaceRail>
          <RailToggle />
        </Workspace>
      </TooltipProvider>,
    );
    expect(slotsOf(html).filter((s) => !s.startsWith("pad-"))).toEqual([]);
    expect(html).toContain('data-slot="pad-workspace"');
    expect(html).toMatch(/<aside[^>]*data-slot="pad-rail"[^>]*aria-label="Workspace"/);
    expect(html).toContain('<nav aria-label="Workspace navigation"');
    // The current page is said, not only drawn.
    expect(html).toMatch(
      /<a(?=[^>]*aria-current="page")(?=[^>]*data-slot="pad-rail-item")[^>]*href="\/"/,
    );
    // Every count looks the same: one class list, whatever item it is on.
    const counts = [
      ...html.matchAll(/<span(?=[^>]*data-slot="pad-rail-count")[^>]*class="([^"]+)"/g),
    ].map(([, c]) => c);
    expect(counts).toHaveLength(3);
    // The count describes the place; its name stays the place's own as the count moves.
    expect(html).toMatch(
      /<a(?=[^>]*aria-describedby="([^"]+)")[^>]*>[\s\S]*?<span(?=[^>]*id="\1")(?=[^>]*aria-hidden="true")[^>]*data-slot="pad-rail-count"/,
    );
    expect(new Set(counts).size).toBe(1);
    expect(counts[0]).toContain("tabular-nums");
    expect(counts[0]).toContain("text-muted-foreground");
    // A labelled group is named by its label; the utilities sit under the scrolling groups.
    expect(html).toMatch(/<fieldset[^>]*aria-labelledby="[^"]+"/);
    expect(html.indexOf(">Settings<")).toBeGreaterThan(html.indexOf(">Tasks<"));
    // On a wide screen the toggle hides and shows the rail, saying which it is.
    expect(html).toMatch(/<button(?=[^>]*aria-label="Hide sidebar")[^>]*aria-expanded="true"/);
  });

  test("a collapsible rail group: its label opens and closes it, and its count describes it", () => {
    const group = (open: boolean) =>
      renderToStaticMarkup(
        <TooltipProvider>
          <Workspace>
            <WorkspaceRail>
              <RailGroup label="Views" count={12} open={open} onOpenChange={() => {}}>
                <span>Tasks</span>
              </RailGroup>
            </WorkspaceRail>
          </Workspace>
        </TooltipProvider>,
      );
    const shown = group(true);
    expect(shown).toMatch(/<button[^>]*aria-expanded="true"/);
    expect(shown).toContain(">Tasks<");
    const hidden = group(false);
    expect(hidden).toMatch(/<button[^>]*aria-expanded="false"/);
    expect(hidden).not.toContain(">Tasks<");
    for (const html of [shown, hidden]) {
      expect(slotsOf(html).filter((s) => !s.startsWith("pad-"))).toEqual([]);
      // The group is named by the label alone; the count says more, in the rail's quiet figures.
      expect(html).toMatch(/<fieldset[^>]*aria-labelledby="([^"]+)"[\s\S]*id="\1"[^>]*>Views</);
      expect(html).toMatch(
        /<button(?=[^>]*aria-describedby="([^"]+)")[\s\S]*<span(?=[^>]*id="\1")[^>]*data-slot="pad-rail-count"[^>]*>12</,
      );
    }
  });

  const Nested = ({ levels, children }: { levels: number; children: ReactNode }) => (
    <RailBranch>
      {levels > 1 ? <Nested levels={levels - 1}>{children}</Nested> : children}
    </RailBranch>
  );

  test("a rail tree: a branch indents behind a guide until it is too deep, an entry holds its disclosure and menu beside its link; an action looks like a place", () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <Workspace>
          <WorkspaceRail
            utilities={
              <>
                <RailItem href="/settings" icon={<span />}>
                  Settings
                </RailItem>
                <RailButton icon={<span />}>Export all</RailButton>
              </>
            }
          >
            <RailGroup label="Pages" count={1} open onOpenChange={() => {}}>
              <Nested levels={6}>
                <RailItem
                  href="/?note=n1"
                  icon={<span />}
                  before={<button type="button">Open the pages under</button>}
                  after={<button type="button">Options for</button>}
                >
                  Garden
                </RailItem>
                <RailMore href="/notes?q=in:n1">View all 12 in Garden</RailMore>
              </Nested>
            </RailGroup>
          </WorkspaceRail>
        </Workspace>
      </TooltipProvider>,
    );
    expect(slotsOf(html).filter((s) => !s.startsWith("pad-"))).toEqual([]);
    // A link can't hold a button: the disclosure and the menu are its siblings, in one entry,
    // which is the row (its surface takes them in).
    expect(html).toMatch(
      /<div(?=[^>]*data-slot="pad-rail-entry")[^>]*><button[^>]*>Open the pages under<\/button><a[^>]*data-slot="pad-rail-item"[\s\S]*?<\/a><span[^>]*><button[^>]*>Options for<\/button><\/span><\/div>/,
    );
    const branches = [
      ...html.matchAll(/<div[^>]*data-slot="pad-rail-branch"[^>]*class="([^"]+)"/g),
    ].map(([, c]) => c);
    expect(branches).toHaveLength(6);
    expect(branches.map((c) => c?.includes("border-l border-border"))).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(html).toMatch(/<a[^>]*data-slot="pad-rail-more"[^>]*href="\/notes\?q=in:n1"/);
    expect(html).toMatch(/<button[^>]*type="button"[^>]*data-slot="pad-rail-button"/);
    // Drawn as the places are: the same row look.
    const looks = [
      ...html.matchAll(
        /<(?:a href="\/settings"|button)[^>]*data-slot="pad-rail-(?:item|button)"[^>]*class="([^"]+)"/g,
      ),
    ].map(([, c]) => c?.replace(" disabled:opacity-50", ""));
    expect(looks).toHaveLength(2);
    expect(new Set(looks).size).toBe(1);
  });

  test("a segmented track: a radio group on one muted track, its segments the app's radios", () => {
    const html = renderToStaticMarkup(
      <Segmented aria-label="Kind" value="note">
        <SegmentedItem value="">All</SegmentedItem>
        <SegmentedItem value="note">Notes</SegmentedItem>
      </Segmented>,
    );
    expect(html).toMatch(
      /<div(?=[^>]*role="radiogroup")(?=[^>]*data-slot="pad-segmented")[^>]*bg-muted/,
    );
    expect(slotsOf(html).filter((s) => s === "pad-segment")).toHaveLength(2);
    expect(html).toMatch(/<span(?=[^>]*data-checked)(?=[^>]*data-slot="pad-segment")[^>]*>Notes</);
  });

  test("a page: a header whose title is its h1, a toolbar, sections, one scrolling column", () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <Page
          width="reading"
          header={
            <PageHeader
              title="Settings"
              leading={<span>back</span>}
              actions={[
                { value: "new", label: "New", primary: true },
                { value: "export", label: "Export" },
              ]}
              onAction={() => {}}
            />
          }
          toolbar={<PageToolbar aria-label="Filters">chips</PageToolbar>}
        >
          <PageSection id="data" title="Data" description="Take your notes out.">
            <Button>Export</Button>
          </PageSection>
        </Page>
      </TooltipProvider>,
    );
    expect(slotsOf(html).filter((s) => !s.startsWith("pad-"))).toEqual([]);
    expect(html).toMatch(/<main[^>]*data-slot="pad-page"/);
    expect(html).toContain('data-slot="pad-page-header"');
    expect(html).toContain('data-slot="pad-page-toolbar"');
    expect(html).toContain('data-slot="pad-page-body"');
    expect(html).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Settings<\/h1>/);
    // A section is a region named by its label, which reads as a small uppercase heading.
    expect(html).toMatch(
      /<section[^>]*data-slot="pad-page-section"[^>]*aria-labelledby="data-heading"/,
    );
    expect(html).toMatch(/<h2(?=[^>]*id="data-heading")[^>]*class="[^"]*uppercase/);
    expect(html).toContain("Take your notes out.");
    // The body is the page's one scroll column, at the reading width.
    expect(html).toMatch(/data-slot="pad-page"[^>]*class="[^"]*--column:960px/);
    expect(html).toMatch(/data-slot="pad-page-body"[^>]*class="[^"]*scroll-column/);
    // On a wide screen every action is a button beside the title.
    expect(html).toMatch(/<button[^>]*>New<\/button>/);
    expect(html).toMatch(/<button[^>]*>Export<\/button>/);
  });

  test("standardized pickers and calendar emit pad- slots and the app's state attributes", () => {
    const options = [
      { value: "eng", label: "Engineering" },
      { value: "design", label: "Design" },
    ];
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <Select label="Kind" options={options} value="eng" onValueChange={() => {}} />
        <Select
          label="Invalid kind"
          options={options}
          value=""
          placeholder="Pick one"
          invalid
          disabled
          onValueChange={() => {}}
        />
        <FilterSelect
          label="Space:"
          options={options}
          allOption={{ label: "All spaces" }}
          value="eng"
          onValueChange={() => {}}
          search={{ label: "Find a Space", empty: "No Space is called" }}
        />
        <InputGroup>
          <InputGroupSelect
            label="Currency"
            options={[{ value: "usd", label: "USD" }]}
            value="usd"
            onValueChange={() => {}}
            search={{ label: "Find a currency", empty: "No currency is called" }}
          />
          <InputGroupSign label="Amount negative" negative={false} onToggle={() => {}} />
          <Input aria-label="Amount" value="10" onValueChange={() => {}} />
        </InputGroup>
        <MultiSelect
          label="Labels"
          options={options}
          value={["eng"]}
          onValueChange={() => {}}
          search={{ label: "Find a label", empty: "No label holds" }}
        />
        <FilterMultiSelect
          label="All 2 tags"
          popupLabel="Pick tags"
          listLabel="All tags"
          options={[{ value: "work", label: "#work", meta: 4 }]}
          value={["work"]}
          onValueChange={() => {}}
          search={{ label: "Find a tag", empty: "No tag holds" }}
        />
        <DateField
          timeZone="UTC"
          label="Due"
          value="2026-12-20"
          locale="en-US"
          weekStart={1}
          onValueChange={() => {}}
        />
        <DateField
          timeZone="UTC"
          label="Locked"
          value=""
          disabled
          invalid
          onValueChange={() => {}}
        />
      </TooltipProvider>,
    );
    expect(slotsOf(html).filter((s) => !s.startsWith("pad-"))).toEqual([]);
    expect(html).toContain('data-slot="pad-select-trigger"');
    expect(html).toContain('data-slot="pad-chip-select"');
    expect(html).toContain('data-slot="pad-multi-select-trigger"');
    expect(html).toContain('data-slot="pad-chip-button"');
    expect(html).toContain('data-slot="pad-date-field"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("data-disabled");
    expect(html).toContain("December 20, 2026");
  });

  test("CaretList ids and SSR render follow the design-layer contract", () => {
    expect(caretOptionId("cl", 2)).toBe("cl-2");
    expect(caretFooterId("cl")).toBe("cl-footer");
    expect(caretActiveId("cl", 1, 3, true)).toBe("cl-1");
    expect(caretActiveId("cl", 3, 3, true)).toBe("cl-footer");
    expect(caretActiveId("cl", 0, 0, true)).toBe("cl-footer");
    expect(caretActiveId("cl", 0, 0, false)).toBeUndefined();

    const html = renderToStaticMarkup(
      <CaretList
        id="cl"
        label="Link to a note"
        textarea={{ current: null }}
        from={0}
        scrolled={0}
        items={[{ id: "n1", label: "Plan", secondary: "Engineering · #q4" }]}
        active={0}
        emptyMessage="No matching notes"
        onPick={() => {}}
        footer={{ label: "Browse all…", onAction: () => {} }}
      />,
    );
    expect(slotsOf(html).filter((s) => !s.startsWith("pad-"))).toEqual([]);
  });

  test("InputGroupSign toggles the leading minus on empty, positive and negative text", () => {
    expect(isNegativeText("")).toBe(false);
    expect(isNegativeText("10")).toBe(false);
    expect(isNegativeText("-")).toBe(true);
    expect(isNegativeText("-10.5")).toBe(true);
    expect(toggleSign("")).toBe("-");
    expect(toggleSign("-")).toBe("");
    expect(toggleSign("10.5")).toBe("-10.5");
    expect(toggleSign("-10.5")).toBe("10.5");
  });
});
