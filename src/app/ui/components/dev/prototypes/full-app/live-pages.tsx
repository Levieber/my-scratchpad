import { Link2Icon, Trash2Icon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  BRL,
  entryInBrl,
  type EntryStatus,
  type LedgerEntry,
} from "@/app/ui/components/dev/prototypes/finances-data";
import {
  QuickEntryForm,
  ReconcileInputsBar,
} from "@/app/ui/components/dev/prototypes/finances-form";
import {
  BudgetsCard,
  KpiCard,
  LedgerTable,
} from "@/app/ui/components/dev/prototypes/finances-parts";
import { Badge } from "@/shared/ui/components/content/badge";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import type { FullNote } from "./state";

export { LiveActivityScreen, LiveTrashScreen } from "./live-activity-trash";

/** Embedded finances components rendered directly inside the Money Notebook's Dashboard layout. */
export function MoneyEmbeddedBody({
  entries,
  onAddEntry,
  onAdvanceStatus,
  onOpenDashboardNote,
}: {
  entries: readonly LedgerEntry[];
  onAddEntry: (entry: Omit<LedgerEntry, "id">) => void;
  onAdvanceStatus: (id: string) => void;
  onOpenDashboardNote: () => void;
}) {
  const [filter, setFilter] = useState<"all" | EntryStatus>("all");
  const [usdRateText, setUsdRateText] = useState("5.40");
  const [statementText, setStatementText] = useState("4565.00");
  const [what, setWhat] = useState("");
  const [amountText, setAmountText] = useState("-42.50");
  const [category, setCategory] = useState<LedgerEntry["category"]>("food");
  const [account, setAccount] = useState<LedgerEntry["account"]>("checking");
  const usdRate = Number.parseFloat(usdRateText) || 5.4;
  const statement = Number.parseFloat(statementText) || 0;

  const totals = useMemo(() => {
    let income = 0;
    let spent = 0;
    let cleared = 0;
    const byCategory: Record<string, number> = {};
    for (const e of entries) {
      const v = entryInBrl(e, usdRate);
      if (v >= 0) income += v;
      else spent += v;
      if (e.account === "checking" && e.status !== "pending") cleared += v;
      if (v < 0) byCategory[e.category] = (byCategory[e.category] ?? 0) + Math.abs(v);
    }
    return { income, spent, balance: income + spent, diff: cleared - statement, byCategory };
  }, [entries, usdRate, statement]);

  const visible = entries.filter((e) => filter === "all" || e.status === filter);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<"all" | EntryStatus>
          aria-label="Filter ledger status"
          value={filter}
          onValueChange={setFilter}
        >
          <SegmentedItem value="all">All</SegmentedItem>
          <SegmentedItem value="pending">Pending</SegmentedItem>
          <SegmentedItem value="cleared">Cleared</SegmentedItem>
          <SegmentedItem value="reconciled">Done</SegmentedItem>
        </Segmented>
        <Button size="sm" variant="outline" onClick={onOpenDashboardNote}>
          Edit dashboard note
        </Button>
      </div>
      <ReconcileInputsBar
        usdRateText={usdRateText}
        statementText={statementText}
        reconcileDiff={totals.diff}
        onUsdRateChange={setUsdRateText}
        onStatementChange={setStatementText}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard
          label="Balance"
          value={BRL.format(totals.balance)}
          sub="Converted to BRL"
          tone="success"
        />
        <KpiCard
          label="Spent"
          value={BRL.format(totals.spent)}
          sub={`${entries.filter((e) => e.amount < 0).length} expenses`}
        />
        <KpiCard
          label="Income"
          value={BRL.format(totals.income)}
          sub={`${entries.filter((e) => e.amount > 0).length} inflows`}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PageSection id="live-budgets" title="Category budgets">
          <BudgetsCard byCategory={totals.byCategory} />
        </PageSection>
        <PageSection id="live-form" title="Record entry">
          <QuickEntryForm
            what={what}
            amountText={amountText}
            category={category}
            account={account}
            onWhatChange={setWhat}
            onAmountChange={setAmountText}
            onCategoryChange={setCategory}
            onAccountChange={setAccount}
            onSubmit={() => {
              const amt = Number.parseFloat(amountText.replace(",", "."));
              if (!what.trim() || Number.isNaN(amt)) return;
              onAddEntry({
                date: "2027-05-11",
                what: what.trim(),
                category,
                account,
                currency: "BRL",
                amount: amt,
                status: "pending",
                author: "You",
              });
              setWhat("");
            }}
          />
        </PageSection>
      </div>
      <PageSection id="live-ledger" title={`Entries (${visible.length})`}>
        {visible.length === 0 ? (
          <ListMessage className="p-0">No entries match this filter.</ListMessage>
        ) : (
          <LedgerTable entries={visible} usdRate={usdRate} onAdvanceStatus={onAdvanceStatus} />
        )}
      </PageSection>
    </div>
  );
}

export function LiveSharedScreen({
  notes,
  sharedIds,
  onOpenNote,
  onRevoke,
}: {
  notes: readonly FullNote[];
  sharedIds: readonly string[];
  onOpenNote: (id: string) => void;
  onRevoke: (id: string) => void;
}) {
  const sharedNotes = notes.filter((n) => sharedIds.includes(n.id));
  return (
    <Page width="list" header={<PageHeader leading={<RailToggle />} title="Shared links" />}>
      {sharedNotes.length === 0 ? (
        <ListMessage className="p-0">No notes are currently shared.</ListMessage>
      ) : (
        <ul className="flex flex-col gap-2">
          {sharedNotes.map((n) => (
            <Row key={n.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <button
                  type="button"
                  className="truncate text-left text-sm font-semibold hover:text-primary"
                  onClick={() => onOpenNote(n.id)}
                >
                  {n.title}
                </button>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <MetaBadge variant="muted">{n.space}</MetaBadge>
                  <Badge variant="outline">
                    <Link2Icon aria-hidden="true" className="size-3" />
                    Public read-only link
                  </Badge>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => toast.success(`Copied link for “${n.title}”`)}
                >
                  Copy link
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onRevoke(n.id)}>
                  <Trash2Icon />
                  Revoke
                </Button>
              </div>
            </Row>
          ))}
        </ul>
      )}
    </Page>
  );
}
