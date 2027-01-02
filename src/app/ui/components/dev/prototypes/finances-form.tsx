import { PlusIcon, ScaleIcon } from "lucide-react";

import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Select } from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";
import { cn } from "@/shared/ui/helpers/utils";

import { BRL, type LedgerEntry } from "./finances-data";

export function ReconcileInputsBar({
  usdRateText,
  statementText,
  reconcileDiff,
  onUsdRateChange,
  onStatementChange,
}: {
  usdRateText: string;
  statementText: string;
  reconcileDiff: number;
  onUsdRateChange: (v: string) => void;
  onStatementChange: (v: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 items-end gap-3 rounded-lg border border-border border-l-4 border-l-success bg-card p-3.5 sm:grid-cols-2 lg:grid-cols-[10rem_12rem_minmax(0,1fr)]">
      <FormField label="USD → BRL (pad-input)">
        <Input
          type="text"
          inputMode="decimal"
          value={usdRateText}
          onValueChange={onUsdRateChange}
        />
      </FormField>
      <FormField label="Checking statement (pad-input)">
        <Input
          type="text"
          inputMode="decimal"
          value={statementText}
          onValueChange={onStatementChange}
        />
      </FormField>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md bg-background px-3 py-2 sm:col-span-2 lg:col-span-1">
        <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <ScaleIcon aria-hidden="true" className="size-4 flex-none" />
          Reconciliation diff:
        </span>
        <span
          className={cn(
            "font-mono text-sm font-semibold tabular-nums",
            Math.abs(reconcileDiff) < 0.01 ? "text-success" : "text-warning",
          )}
        >
          {Math.abs(reconcileDiff) < 0.01 ? "R$ 0.00 · Balanced" : BRL.format(reconcileDiff)}
        </span>
      </div>
    </div>
  );
}

export function QuickEntryForm({
  what,
  amountText,
  category,
  account,
  onWhatChange,
  onAmountChange,
  onCategoryChange,
  onAccountChange,
  onSubmit,
}: {
  what: string;
  amountText: string;
  category: LedgerEntry["category"];
  account: LedgerEntry["account"];
  onWhatChange: (v: string) => void;
  onAmountChange: (v: string) => void;
  onCategoryChange: (v: LedgerEntry["category"]) => void;
  onAccountChange: (v: LedgerEntry["account"]) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField label="What">
          <Input
            value={what}
            onValueChange={onWhatChange}
            placeholder="e.g. Bakery, Utility bill…"
          />
        </FormField>
        <FormField label="Amount (BRL, minus for expense)">
          <Input
            type="text"
            inputMode="decimal"
            value={amountText}
            onValueChange={onAmountChange}
          />
        </FormField>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField label="Category">
          <Select
            label="Category"
            value={category}
            options={[
              { value: "food", label: "Food" },
              { value: "home", label: "Home" },
              { value: "transport", label: "Transport" },
              { value: "software", label: "Software" },
              { value: "salary", label: "Salary" },
            ]}
            onValueChange={(next) => onCategoryChange(next as LedgerEntry["category"])}
          />
        </FormField>
        <FormField label="Account">
          <Select
            label="Account"
            value={account}
            options={[
              { value: "checking", label: "Checking" },
              { value: "card", label: "Credit card" },
            ]}
            onValueChange={(next) => onAccountChange(next as LedgerEntry["account"])}
          />
        </FormField>
      </div>
      <div className="flex justify-end">
        <Button onClick={onSubmit}>
          <PlusIcon />
          Record entry
        </Button>
      </div>
    </div>
  );
}
