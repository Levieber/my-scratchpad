import { MetaBadge } from "@/shared/ui/components/content/meta-badge";

import type { FullNote } from "./state";

export function TableLayoutView({
  notes,
  onOpen,
}: {
  notes: readonly FullNote[];
  onOpen: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-152 border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/50 text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Title</th>
            <th className="px-3 py-2 font-medium">Notebook</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Author</th>
            <th className="px-3 py-2 font-medium">Due</th>
            <th className="px-3 py-2 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {notes.map((n) => (
            <tr key={n.id} className="hover:bg-muted/30">
              <td className="max-w-xs px-3 py-2 font-medium">
                <button
                  type="button"
                  className="text-left wrap-anywhere hover:text-primary focus-ring"
                  onClick={() => onOpen(n.id)}
                >
                  {n.title}
                </button>
              </td>
              <td className="px-3 py-2 whitespace-nowrap">
                <MetaBadge variant="muted">{n.space}</MetaBadge>
              </td>
              <td className="px-3 py-2 font-mono text-xs whitespace-nowrap uppercase">
                {n.status}
              </td>
              <td className="px-3 py-2 whitespace-nowrap">
                {n.author === "You" ? (
                  <span className="text-xs text-muted-foreground">You</span>
                ) : (
                  <MetaBadge variant="secondary">{n.author}</MetaBadge>
                )}
              </td>
              <td className="px-3 py-2 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                {n.props.due ?? "—"}
              </td>
              <td className="px-3 py-2 text-right font-mono text-xs whitespace-nowrap tabular-nums">
                {n.props.amount ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border bg-muted/40 text-xs font-semibold">
            <td colSpan={5} className="px-3 py-2 text-muted-foreground">
              Totals (clean table — Sticky slips never break sorting)
            </td>
            <td className="px-3 py-2 text-right font-mono text-success tabular-nums">
              R$ 3.954,10
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
