import { useRef } from "react";

import { typedTag } from "@/modules/access/ui/helpers/limit";
import { matchTags } from "@/modules/notes/ui/helpers/listing";
import { useTagsData } from "@/modules/notes/ui/hooks/notes.hook";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/components/controls/combobox";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { t } from "@/shared/ui/helpers/lang";

const SUGGESTED = 8;

/**
 * The one tag an app or a token is limited to, if any. It says how many notes that is, so a
 * misspelled tag, which would read nothing, is seen before it is approved.
 */
export function LimitField({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const known = useTagsData();
  const tags = known ?? [];
  const tag = typedTag(value);
  const count = tags.find((x) => x.tag === tag)?.count ?? 0;
  // Until the tags are here, nothing says whether this one is in use.
  const reach = count > 0 ? t.limit.some(count) : known && t.limit.unused;
  return (
    <Combobox
      items={matchTags(tags, value).slice(0, SUGGESTED)}
      itemToStringValue={(x) => x.tag}
      value={value}
      openOnFocus
      onValueChange={(next) => onChange(next)}
    >
      <FormField label={t.limit.label} hint={tag === null ? t.limit.none : reach}>
        <div ref={anchor}>
          <ComboboxInput
            disabled={disabled}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className="w-full"
          />
        </div>
      </FormField>
      <ComboboxContent container={anchor} aria-label={t.notes.allTags}>
        <ComboboxList>
          {(x: (typeof tags)[number]) => (
            <ComboboxItem key={x.tag} value={x}>
              <span className="min-w-0 truncate">{`#${x.tag}`}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
