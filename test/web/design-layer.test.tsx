import { describe, expect, test } from "bun:test";

import { renderToStaticMarkup } from "react-dom/server";

import { Badge } from "@/web/components/shell/badge";
import { Button } from "@/web/components/shell/button";
import { Checkbox } from "@/web/components/shell/checkbox";
import {
  MultiChoice,
  MultiChoiceItem,
  SingleChoice,
  SingleChoiceItem,
} from "@/web/components/shell/choice";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/web/components/shell/combobox";
import { ConfirmDialog } from "@/web/components/shell/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/web/components/shell/dialog";
import { FormField } from "@/web/components/shell/form-field";
import { Hint, TooltipProvider } from "@/web/components/shell/hint";
import { IconButton } from "@/web/components/shell/icon-button";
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
} from "@/web/components/shell/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Switch } from "@/web/components/shell/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/shell/tabs";
import { Input, Textarea } from "@/web/components/shell/text-input";
import { Toaster } from "@/web/components/shell/toaster";
import { Toggle } from "@/web/components/shell/toggle";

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
        <FormField label="Name" error="Taken">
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
});
