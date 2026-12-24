import { LayoutGridIcon, ListIcon, PinIcon, TableIcon } from "lucide-react";
import { useState } from "react";

import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import {
  MultiChoice,
  MultiChoiceItem,
  Segmented,
  SegmentedItem,
  SingleChoice,
  SingleChoiceItem,
} from "@/shared/ui/components/controls/choice";
import { Switch } from "@/shared/ui/components/controls/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/components/controls/tabs";
import { Toggle } from "@/shared/ui/components/controls/toggle";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ThemeSwitcher } from "@/shared/ui/components/frame/theme-switcher";

export function ChoicesSection() {
  const [pinned, setPinned] = useState(true);
  const [author, setAuthor] = useState("me");
  const [layout, setLayout] = useState("list");
  const [density, setDensity] = useState("comfortable");
  const [facets, setFacets] = useState<string[]>(["pinned"]);
  const [checked, setChecked] = useState(true);
  const [unchecked, setUnchecked] = useState(false);
  const [switched, setSwitched] = useState(true);
  const [switchedOff, setSwitchedOff] = useState(false);
  const [tab, setTab] = useState("read");

  return (
    <PageSection
      id="choices"
      title="Choices, toggles & tabs"
      description="Radio tracks, toggles, checkboxes, switches, tabs, and the theme switcher."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ShowcaseCard title="Segmented" note="selected, mark dot, disabled">
          <StateRow label="Text track">
            <Segmented aria-label="Sample author filter" value={author} onValueChange={setAuthor}>
              <SegmentedItem value="anyone">Anyone</SegmentedItem>
              <SegmentedItem value="me">Me</SegmentedItem>
              <SegmentedItem value="agents">Agents</SegmentedItem>
              <SegmentedItem value="archived" disabled>
                Archived
              </SegmentedItem>
            </Segmented>
          </StateRow>
          <StateRow label="Icon track with view mark">
            <Segmented aria-label="Sample layout picker" value={layout} onValueChange={setLayout}>
              <SegmentedItem value="list" aria-label="List layout">
                <ListIcon />
              </SegmentedItem>
              <SegmentedItem value="grid" aria-label="Grid layout (the view's)" mark>
                <LayoutGridIcon />
              </SegmentedItem>
              <SegmentedItem value="table" aria-label="Table layout">
                <TableIcon />
              </SegmentedItem>
            </Segmented>
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard title="Toggle, SingleChoice & MultiChoice" note="pressed, checked, disabled">
          <StateRow label="Toggle">
            <Toggle value={pinned} onValueChange={setPinned} variant="outline">
              <PinIcon />
              Pin
            </Toggle>
            <Toggle value={false} onValueChange={() => {}} variant="outline">
              Unpressed
            </Toggle>
            <Toggle value={false} disabled variant="outline">
              Disabled toggle
            </Toggle>
          </StateRow>
          <StateRow label="SingleChoice">
            <SingleChoice
              aria-label="Sample density"
              value={density}
              onValueChange={setDensity}
              variant="outline"
              size="sm"
            >
              <SingleChoiceItem value="compact">Compact</SingleChoiceItem>
              <SingleChoiceItem value="comfortable">Comfortable</SingleChoiceItem>
              <SingleChoiceItem value="locked" disabled>
                Locked
              </SingleChoiceItem>
            </SingleChoice>
          </StateRow>
          <StateRow label="MultiChoice">
            <MultiChoice
              aria-label="Sample facets"
              value={facets}
              onValueChange={setFacets}
              variant="outline"
              size="sm"
            >
              <MultiChoiceItem value="pinned">Pinned</MultiChoiceItem>
              <MultiChoiceItem value="shared">Shared</MultiChoiceItem>
              <MultiChoiceItem value="offline" disabled>
                Offline
              </MultiChoiceItem>
            </MultiChoice>
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard title="Checkbox & Switch" note="unchecked, checked, disabled">
          <StateRow label="Checkbox">
            <Checkbox
              className="size-6"
              value={unchecked}
              onValueChange={setUnchecked}
              label="Include archived"
            />
            <Checkbox
              className="size-6"
              value={checked}
              onValueChange={setChecked}
              label="Include history"
            />
            <Checkbox className="size-6" value={false} disabled label="Disabled unchecked" />
            <Checkbox className="size-6" value disabled label="Disabled checked" />
          </StateRow>
          <StateRow label="Switch">
            <Switch value={switchedOff} onValueChange={setSwitchedOff} label="Compact rows" />
            <Switch value={switched} onValueChange={setSwitched} label="Show reviewed" />
            <Switch value={false} disabled label="Disabled off" />
            <Switch value disabled label="Disabled on" />
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard title="Tabs & ThemeSwitcher" note="underlined tabs, live theme">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="read">Read</TabsTrigger>
              <TabsTrigger value="write">Write</TabsTrigger>
              <TabsTrigger value="diff">Diff</TabsTrigger>
              <TabsTrigger value="locked" disabled>
                Locked
              </TabsTrigger>
            </TabsList>
            <TabsContent value="read" className="pt-2 text-caption text-muted-foreground">
              Rendered markdown preview panel.
            </TabsContent>
            <TabsContent value="write" className="pt-2 text-caption text-muted-foreground">
              Raw markdown editing panel.
            </TabsContent>
            <TabsContent value="diff" className="pt-2 text-caption text-muted-foreground">
              Side-by-side revision diff panel.
            </TabsContent>
          </Tabs>
          <StateRow label="ThemeSwitcher (live)">
            <ThemeSwitcher />
          </StateRow>
        </ShowcaseCard>
      </div>
    </PageSection>
  );
}
