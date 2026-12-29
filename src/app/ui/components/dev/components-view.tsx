import { LayoutTemplateIcon } from "lucide-react";
import { useState } from "react";

import { ActionsSection } from "@/app/ui/components/dev/sections/actions-section";
import { ChipsBadgesSection } from "@/app/ui/components/dev/sections/chips-badges-section";
import { ChoicesSection } from "@/app/ui/components/dev/sections/choices-section";
import { InputsSection } from "@/app/ui/components/dev/sections/inputs-section";
import { MessagesSection } from "@/app/ui/components/dev/sections/messages-section";
import { OverlaysSection } from "@/app/ui/components/dev/sections/overlays-section";
import { SurfacesSection } from "@/app/ui/components/dev/sections/surfaces-section";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Page, PageHeader, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";

type Category =
  | "all"
  | "actions"
  | "choices"
  | "chips"
  | "inputs"
  | "overlays"
  | "surfaces"
  | "messages";

const CATEGORIES: { value: Category; label: string }[] = [
  { value: "all", label: "All" },
  { value: "actions", label: "Actions" },
  { value: "choices", label: "Choices" },
  { value: "chips", label: "Chips" },
  { value: "inputs", label: "Inputs" },
  { value: "overlays", label: "Overlays" },
  { value: "surfaces", label: "Surfaces" },
  { value: "messages", label: "Messages" },
];

export function ComponentsView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [category, setCategory] = useState<Category>("all");
  const show = (section: Exclude<Category, "all">) => category === "all" || category === section;

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={<RailToggle />}
          title="Components"
          actions={[
            {
              value: "prototypes",
              label: "Prototypes",
              icon: <LayoutTemplateIcon />,
            },
          ]}
          onAction={(value) => {
            if (value === "prototypes") onNavigate("/_dev/prototypes");
          }}
        />
      }
      toolbar={
        <PageToolbar aria-label="Component categories">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<Category>
              aria-label="Filter component category"
              value={category}
              onValueChange={setCategory}
              className="flex-wrap"
            >
              {CATEGORIES.map((c) => (
                <SegmentedItem key={c.value} value={c.value}>
                  {c.label}
                </SegmentedItem>
              ))}
            </Segmented>
          </div>
        </PageToolbar>
      }
    >
      {show("actions") && <ActionsSection />}
      {show("choices") && <ChoicesSection />}
      {show("chips") && <ChipsBadgesSection />}
      {show("inputs") && <InputsSection />}
      {show("overlays") && <OverlaysSection />}
      {show("surfaces") && <SurfacesSection />}
      {show("messages") && <MessagesSection />}
    </Page>
  );
}
