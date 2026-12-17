import { TotalsList } from "@/web/components/notes/totals-line";
import { useViewTotals } from "@/web/hooks/totals.hook";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

/** The table's footer: the view's totals over every note its search finds, not the rows shown. */
export function TableTotals({ columns, stacked }: { columns: number; stacked: boolean }) {
  const { overall, failed } = useViewTotals(false);
  if (!failed && overall.length === 0) return null;
  return (
    <tfoot className={stacked ? "max-wide:block" : undefined}>
      <tr className={cn("bg-muted", stacked && "max-wide:block")}>
        <td
          colSpan={columns}
          className={cn("border-t border-border px-3 py-2", stacked && "max-wide:block")}
        >
          {failed ? (
            <p role="alert" className="text-caption text-destructive">
              {t.groups.totalsFailed(failed)}
            </p>
          ) : (
            <TotalsList totals={overall} />
          )}
        </td>
      </tr>
    </tfoot>
  );
}
