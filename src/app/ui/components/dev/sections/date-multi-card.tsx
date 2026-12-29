import { useState } from "react";

import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { DateField } from "@/shared/ui/components/controls/date-field";
import {
  FilterMultiSelect,
  MultiSelect,
  type MultiSelectOption,
} from "@/shared/ui/components/controls/multi-select";

const TAGS: MultiSelectOption[] = [
  { value: "design", label: "#design", keywords: "design", meta: 14 },
  { value: "status:open", label: "#status:open", keywords: "status:open", meta: 9 },
  { value: "planning", label: "#planning", keywords: "planning", meta: 5 },
  { value: "archive", label: "#archive", keywords: "archive", meta: 2 },
];

const noop = () => {};

export function DateMultiCard() {
  const [selectedTags, setSelectedTags] = useState<string[]>(["design", "planning"]);
  const [emptyTags, setEmptyTags] = useState<string[]>([]);
  const [due, setDue] = useState("2026-12-20");
  const [emptyDate, setEmptyDate] = useState("");
  const [euroDate, setEuroDate] = useState("2026-12-21");

  return (
    <ShowcaseCard
      title="MultiSelect & DateField"
      note="searchable multi-select, calendar, keyboard & locale"
    >
      <StateRow label="MultiSelect (field & chip)">
        <MultiSelect
          label="Tags field"
          popupLabel="Pick sample tags"
          listLabel="Sample tags"
          options={TAGS}
          value={selectedTags}
          onValueChange={setSelectedTags}
          search={{ label: "Find a tag", empty: "No tag holds" }}
        />
        <MultiSelect
          label="Empty tags"
          options={TAGS}
          value={emptyTags}
          placeholder="Pick tags…"
          onValueChange={setEmptyTags}
          search={{ label: "Find an empty tag", empty: "No tag holds" }}
        />
        <FilterMultiSelect
          label={`All ${TAGS.length} tags`}
          popupLabel="Pick filter tags"
          listLabel="Filter tags"
          options={TAGS}
          value={selectedTags}
          onValueChange={setSelectedTags}
          search={{ label: "Find a filter tag", empty: "No tag holds" }}
        />
      </StateRow>
      <StateRow label="MultiSelect disabled & invalid">
        <MultiSelect
          label="Disabled tags"
          options={TAGS}
          value={["design"]}
          disabled
          onValueChange={noop}
        />
        <MultiSelect
          label="Invalid tags"
          options={TAGS}
          value={[]}
          placeholder="Choose at least one…"
          invalid
          onValueChange={noop}
        />
      </StateRow>
      <StateRow label="DateField (populated, empty, localized Mon-start)">
        <DateField timeZone="UTC" label="Due date" value={due} onValueChange={setDue} />
        <DateField
          timeZone="UTC"
          label="Start date"
          value={emptyDate}
          onValueChange={setEmptyDate}
        />
        <DateField
          timeZone="UTC"
          label="German calendar"
          value={euroDate}
          locale="de-DE"
          weekStart={1}
          onValueChange={setEuroDate}
        />
      </StateRow>
      <StateRow label="DateField disabled & invalid">
        <DateField
          timeZone="UTC"
          label="Locked date"
          value="2026-12-20"
          disabled
          onValueChange={noop}
        />
        <DateField timeZone="UTC" label="Required date" value="" invalid onValueChange={noop} />
      </StateRow>
    </ShowcaseCard>
  );
}
