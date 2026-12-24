import { useLayoutEffect, useRef, useState } from "react";

import { chipTags, fitCount } from "@/modules/notes/ui/helpers/listing";
import { useTags } from "@/modules/notes/ui/hooks/notes.hook";
import { TagPicker } from "@/modules/properties/ui/components/tag-picker";
import { useTagFilter } from "@/modules/properties/ui/hooks/tag-filter.hook";
import { ChipToggle } from "@/shared/ui/components/content/chip";
import { MultiChoice } from "@/shared/ui/components/controls/choice";
import { t } from "@/shared/ui/helpers/lang";

// Between chips, as `gap-1.5` draws it.
const GAP = 6;

/**
 * The most used tags as chips, and the selected ones wherever they rank, on one line: as many as
 * fit, so the toolbar keeps its height whatever the tags are called and the list keeps the
 * screen. Every tag, and a property's values, is one search away in the picker.
 */
export function TagChips() {
  const tags = useTags();
  const { selected, onValueChange } = useTagFilter();
  const chips = chipTags(tags, selected);
  const row = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(chips.length);
  const names = chips.map((x) => x.tag).join("\n");

  // Measured on chips drawn off screen, so the row is only ever made of the ones that fit; again
  // when the chips change (`names`) or the room does.
  useLayoutEffect(() => {
    if (!names) return undefined;
    const measure = () => {
      if (!row.current || !probe.current) return;
      const picker = row.current.querySelector<HTMLElement>("[data-fit-end]");
      const room = row.current.clientWidth - (picker?.offsetWidth ?? 0) - GAP;
      const widths = [...(probe.current.firstElementChild?.children ?? [])].map(
        (c) => (c as HTMLElement).offsetWidth,
      );
      setFit(fitCount(widths, room, GAP));
    };
    measure();
    const watch = new ResizeObserver(measure);
    if (row.current) watch.observe(row.current);
    return () => watch.disconnect();
  }, [names]);

  if (tags.length === 0) return null;
  const shown = chips.slice(0, Math.max(fit, selected.length));
  const chip = (x: (typeof chips)[number]) => (
    <ChipToggle key={x.tag} value={x.tag}>
      #{x.tag}
      <span className="text-muted-foreground tabular-nums in-aria-pressed:text-background">
        {x.count}
      </span>
    </ChipToggle>
  );
  return (
    <div ref={row} className="relative flex w-full min-w-0 items-center gap-1.5">
      <MultiChoice
        aria-label={t.common.tags}
        spacing={1.5}
        className="min-w-0 flex-nowrap overflow-hidden"
        value={selected}
        onValueChange={onValueChange}
      >
        {shown.map(chip)}
      </MultiChoice>
      <div data-fit-end className="flex-none">
        <TagPicker />
      </div>
      <div
        ref={probe}
        aria-hidden="true"
        inert
        className="invisible absolute top-0 left-0 -z-10 flex whitespace-nowrap"
      >
        <MultiChoice aria-hidden="true" spacing={1.5} className="flex-nowrap" value={[]}>
          {chips.map(chip)}
        </MultiChoice>
      </div>
    </div>
  );
}
