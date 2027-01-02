import { BookMarkedIcon, PlusIcon } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/shared/ui/components/content/badge";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import {
  BRL,
  entryInBrl,
  type EntryStatus,
  INITIAL_ENTRIES,
  type LedgerEntry,
} from "./finances-data";
import { QuickEntryForm, ReconcileInputsBar } from "./finances-form";
import { BudgetsCard, KpiCard, LedgerTable } from "./finances-parts";
import type { PrototypeProps } from "./starter";

type StatusFilter = "all" | EntryStatus;

export function FinancesDashboardPrototype({ bare = false, state = "full" }: PrototypeProps) {
  const isReconcile = state === "reconcile";
  const seq = useRef(1);
  const [entries, setEntries] = useState<LedgerEntry[]>(state === "empty" ? [] : INITIAL_ENTRIES);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(isReconcile ? "pending" : "all");
  const [usdRateText, setUsdRateText] = useState("5.40");
  const [statementText, setStatementText] = useState("4565.00");
  const [showForm, setShowForm] = useState(!isReconcile);
  const [what, setWhat] = useState("");
  const [amountText, setAmountText] = useState("-42.50");
  const [category, setCategory] = useState<LedgerEntry["category"]>("food");
  const [account, setAccount] = useState<LedgerEntry["account"]>("checking");

  const usdRate = Number.parseFloat(usdRateText) || 5.4;
  const statement = Number.parseFloat(statementText) || 0;

  const totals = useMemo(() => {
    let income = 0;
    let spent = 0;
    let clearedChecking = 0;
    const byCategory: Record<string, number> = {};
    for (const e of entries) {
      const v = entryInBrl(e, usdRate);
      if (v >= 0) income += v;
      else spent += v;
      if (e.account === "checking" && e.status !== "pending") clearedChecking += v;
      if (v < 0) byCategory[e.category] = (byCategory[e.category] ?? 0) + Math.abs(v);
    }
    return {
      income,
      spent,
      balance: income + spent,
      reconcileDiff: clearedChecking - statement,
      byCategory,
    };
  }, [entries, usdRate, statement]);

  const visible = entries.filter((e) => statusFilter === "all" || e.status === statusFilter);

  const addEntry = () => {
    const parsed = Number.parseFloat(amountText.replace(",", "."));
    if (!what.trim() || Number.isNaN(parsed)) {
      toast.error("Enter a description and numeric amount");
      return;
    }
    const created: LedgerEntry = {
      id: `f-${seq.current++}`,
      date: "2027-05-11",
      what: what.trim(),
      category,
      account,
      currency: "BRL",
      amount: parsed,
      status: "pending",
      author: "You",
    };
    setEntries((prev) => [created, ...prev]);
    setWhat("");
    toast.success(`Added “${created.what}” (${BRL.format(created.amount)})`);
  };

  const advanceStatus = (id: string) =>
    setEntries((prev) =>
      prev.map((e) =>
        e.id === id
          ? {
              ...e,
              status:
                e.status === "pending"
                  ? "cleared"
                  : e.status === "cleared"
                    ? "reconciled"
                    : "pending",
            }
          : e,
      ),
    );

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Money · May 2027"
          actions={[
            {
              value: "toggle-form",
              label: showForm ? "Hide quick entry" : "Quick entry",
              short: "Entry",
              icon: <PlusIcon />,
              primary: true,
            },
          ]}
          onAction={() => setShowForm((open) => !open)}
        />
      }
      toolbar={
        <PageToolbar aria-label="Ledger filters">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                <BookMarkedIcon aria-hidden="true" className="size-3 text-success" />
                Ledger notebook · kind:records
              </Badge>
              <Segmented<StatusFilter>
                aria-label="Filter entries by status"
                value={statusFilter}
                onValueChange={setStatusFilter}
              >
                <SegmentedItem value="all">All ({entries.length})</SegmentedItem>
                <SegmentedItem value="pending">
                  Pending ({entries.filter((e) => e.status === "pending").length})
                </SegmentedItem>
                <SegmentedItem value="cleared">Cleared</SegmentedItem>
                <SegmentedItem value="reconciled">Reconciled</SegmentedItem>
              </Segmented>
            </div>
            <span className="text-xs text-muted-foreground">
              Built on pad-input, pad-total, pad-form & pad-view
            </span>
          </div>
        </PageToolbar>
      }
    >
      <ReconcileInputsBar
        usdRateText={usdRateText}
        statementText={statementText}
        reconcileDiff={totals.reconcileDiff}
        onUsdRateChange={setUsdRateText}
        onStatementChange={setStatementText}
      />

      <PageSection id="kpi-strip" title="Totals (pad-total)">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <KpiCard
            label="Balance this month"
            value={BRL.format(totals.balance)}
            sub="All accounts converted to BRL"
            tone={totals.balance >= 0 ? "success" : "destructive"}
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
      </PageSection>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PageSection id="budgets" title="Category budgets">
          <BudgetsCard byCategory={totals.byCategory} />
        </PageSection>
        {showForm && (
          <PageSection id="quick-form" title="Add entry (pad-form)">
            <QuickEntryForm
              what={what}
              amountText={amountText}
              category={category}
              account={account}
              onWhatChange={setWhat}
              onAmountChange={setAmountText}
              onCategoryChange={setCategory}
              onAccountChange={setAccount}
              onSubmit={addEntry}
            />
          </PageSection>
        )}
      </div>

      <PageSection
        id="ledger-table"
        title={`Entries (${visible.length})`}
        description="Click a status badge to cycle pending → cleared → reconciled. Stationery frames the outer Space without softening tabular clarity."
      >
        {visible.length === 0 ? (
          <ListMessage className="p-0">No ledger entries match this filter.</ListMessage>
        ) : (
          <LedgerTable entries={visible} usdRate={usdRate} onAdvanceStatus={advanceStatus} />
        )}
      </PageSection>
    </Page>
  );
}
