import { useState } from "react";

import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { Badge } from "@/shared/ui/components/content/badge";
import {
  ChipButton,
  ChipRemove,
  ChipSelect,
  ChipToggle,
} from "@/shared/ui/components/content/chip";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { MultiChoice } from "@/shared/ui/components/controls/choice";
import { PageSection } from "@/shared/ui/components/frame/page";

export function ChipsBadgesSection() {
  const [tags, setTags] = useState<string[]>(["design"]);
  const [operators, setOperators] = useState<string[]>(["in:engineering", "#due<today"]);

  return (
    <PageSection
      id="chips"
      title="Chips & badges"
      description="Filter chips, removable search operators, status badges, and quiet meta badges."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ShowcaseCard title="Chips" note="ChipToggle, ChipButton, ChipSelect, ChipRemove">
          <StateRow label="ChipToggle inside MultiChoice">
            <MultiChoice
              aria-label="Sample tags"
              value={tags}
              onValueChange={setTags}
              spacing={1.5}
              className="flex-wrap"
            >
              <ChipToggle value="design">#design</ChipToggle>
              <ChipToggle value="planning">#planning</ChipToggle>
              <ChipToggle value="tasks">#tasks</ChipToggle>
              <ChipToggle value="frozen" disabled>
                #frozen
              </ChipToggle>
            </MultiChoice>
          </StateRow>
          <StateRow label="ChipButton, ChipSelect & ChipRemove">
            <ChipButton onClick={() => {}}>All 24 tags</ChipButton>
            <ChipSelect label="Columns:" onClick={() => {}}>
              status:…
            </ChipSelect>
            {operators.map((op) => (
              <ChipRemove
                key={op}
                aria-label={`Remove ${op}`}
                onClick={() => setOperators((cur) => cur.filter((x) => x !== op))}
              >
                {op}
              </ChipRemove>
            ))}
            {operators.length === 0 && (
              <ChipButton onClick={() => setOperators(["in:engineering", "#due<today"])}>
                Restore chips
              </ChipButton>
            )}
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard
          title="Badge & MetaBadge"
          note="default, secondary, outline, muted, destructive"
        >
          <StateRow label="Badge">
            <Badge>Default</Badge>
            <Badge variant="secondary">claude-code</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="destructive">Destructive</Badge>
          </StateRow>
          <StateRow label="MetaBadge">
            <MetaBadge>Default</MetaBadge>
            <MetaBadge variant="secondary">codex</MetaBadge>
            <MetaBadge variant="outline">Current</MetaBadge>
            <MetaBadge variant="muted">#design</MetaBadge>
            <MetaBadge variant="destructive">Over limit</MetaBadge>
          </StateRow>
        </ShowcaseCard>
      </div>
    </PageSection>
  );
}
