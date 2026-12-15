import { TotalsList } from "@/web/components/notes/totals-line";
import { useViewTotals } from "@/web/hooks/totals.hook";
import { t } from "@/web/lib/lang";

/** The table's footer: the view's totals over every note its search finds, not the rows shown. */
export function TableTotals({ columns }: { columns: number }) {
  const { overall, failed } = useViewTotals(false);
  if (!failed && overall.length === 0) return null;
  return (
    <tfoot>
      <tr className="bg-muted">
        <td colSpan={columns} className="border-t border-border px-3 py-2">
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
