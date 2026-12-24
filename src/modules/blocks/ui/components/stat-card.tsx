import type { SharedNote } from "@/app/ui/helpers/api";
import type { PadStatData } from "@/modules/blocks/domain/components";
import { CARD_SURFACE } from "@/modules/blocks/ui/components/card-surface";
import { closeNote } from "@/modules/editor/ui/hooks/editor.hook";
import { useCount } from "@/modules/notes/ui/hooks/notes.hook";
import { useSearch } from "@/modules/search/ui/hooks/search.hook";
import { Loading } from "@/shared/ui/components/messages/loading";
import { locale, t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useWide } from "@/shared/ui/hooks/wide.hook";

const CARD = cn(
  CARD_SURFACE,
  "items-center justify-between gap-3 text-left wide:flex-col wide:items-stretch wide:justify-start wide:gap-1",
);

function StatBody({
  label,
  query,
  count,
}: {
  label: string;
  /** The search it counts; a visitor isn't shown it. */
  query: string | null;
  count: number | undefined;
}) {
  const formatted = count === undefined ? <Loading shape="figure" /> : count.toLocaleString(locale);
  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 wide:contents">
        <span className="truncate text-label font-semibold tracking-wider text-muted-foreground uppercase">
          {label}
        </span>
        {query !== null && (
          <span className="truncate font-mono text-xs text-muted-foreground wide:order-3">
            {query}
          </span>
        )}
      </div>
      <span className="shrink-0 text-2xl font-bold text-foreground tabular-nums wide:order-2">
        {formatted}
      </span>
    </>
  );
}

/** A live `pad-stat` card in the Read view: counts matching notes and opens its search on click. */
export function StatCard({ stat, nested = false }: { stat: PadStatData; nested?: boolean }) {
  const count = useCount(stat.query);
  const { filter } = useSearch();
  const wide = useWide();
  return (
    <button
      type="button"
      data-slot="pad-stat"
      onClick={() => {
        filter(stat.query);
        if (!wide) closeNote();
      }}
      className={cn(
        CARD,
        "w-full transition-colors focus-ring desktop-mouse:hover:border-input",
        !nested && "my-3",
      )}
    >
      <StatBody label={stat.label} query={stat.query} count={count} />
    </button>
  );
}

/** A read-only `pad-stat` card on a shared page: counts only shared notes, as the server did. */
export function SharedStatCard({
  found,
  nested = false,
}: {
  found: SharedNote["stats"][number] | undefined;
  nested?: boolean;
}) {
  const label = found?.label ?? "";
  return (
    <section
      data-slot="pad-stat"
      aria-label={t.components.statRegion(label)}
      className={cn(CARD, !nested && "my-3")}
    >
      <StatBody label={label} query={null} count={found?.count ?? 0} />
    </section>
  );
}
