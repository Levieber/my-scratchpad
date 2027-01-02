import { BookMarkedIcon, PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";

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
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

export { LiveActivityScreen, LiveTrashScreen } from "./live-activity-trash";

export function LiveFinancesScreen({
  entries,
  initialFilter = "all",
  onAddEntry,
  onAdvanceStatus,
}: {
  entries: readonly LedgerEntry[];
  initialFilter?: "all" | "pending" | undefined;
  onAddEntry: (entry: Omit<LedgerEntry, "id">) => void;
  onAdvanceStatus: (id: string) => void;
}) {
  const [filter, setFilter] = useState<"all" | EntryStatus>(initialFilter);
  const [usdRateText, setUsdRateText] = useState("5.40");
  const [statementText, setStatementText] = useState("4565.00");
  const [showForm, setShowForm] = useState(true);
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
    <Page
      width="wide"
      header={
        <PageHeader
          leading={<RailToggle />}
          title="Money · May 2027"
          actions={[
            {
              value: "form",
              label: showForm ? "Hide form" : "Quick entry",
              short: "Entry",
              icon: <PlusIcon />,
              primary: true,
            },
          ]}
          onAction={() => setShowForm((v) => !v)}
        />
      }
      toolbar={
        <PageToolbar aria-label="Ledger filters">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              <BookMarkedIcon aria-hidden="true" className="size-3 text-success" />
              Money Notebook · kind:records
            </Badge>
            <Segmented<"all" | EntryStatus>
              aria-label="Filter status"
              value={filter}
              onValueChange={setFilter}
            >
              <SegmentedItem value="all">All</SegmentedItem>
              <SegmentedItem value="pending">Pending</SegmentedItem>
              <SegmentedItem value="cleared">Cleared</SegmentedItem>
              <SegmentedItem value="reconciled">Done</SegmentedItem>
            </Segmented>
          </div>
        </PageToolbar>
      }
    >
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
        {showForm && (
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
        )}
      </div>
      <PageSection id="live-ledger" title={`Entries (${visible.length})`}>
        {visible.length === 0 ? (
          <ListMessage className="p-0">No entries match this filter.</ListMessage>
        ) : (
          <LedgerTable entries={visible} usdRate={usdRate} onAdvanceStatus={onAdvanceStatus} />
        )}
      </PageSection>
    </Page>
  );
}
