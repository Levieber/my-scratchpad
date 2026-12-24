import { TABLE_NARROW, type TableNarrow } from "@/modules/views/domain/layouts";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { t } from "@/shared/ui/helpers/lang";

/** Which way a table shows on a phone; a wide screen always shows it as columns. */
export function NarrowTable({
  value,
  onChange,
}: {
  value: TableNarrow;
  onChange: (next: TableNarrow) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <SectionLabel render={<span />}>{t.properties.narrowTable}</SectionLabel>
      <Segmented<TableNarrow>
        aria-label={t.properties.narrowTable}
        value={value}
        onValueChange={onChange}
      >
        {TABLE_NARROW.map((way) => (
          <SegmentedItem key={way} value={way}>
            {t.properties.narrowWays[way]}
          </SegmentedItem>
        ))}
      </Segmented>
    </div>
  );
}
