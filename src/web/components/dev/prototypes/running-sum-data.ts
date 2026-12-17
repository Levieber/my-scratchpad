import type { ChartData } from "@/shared/chart";
import { formatResult } from "@/shared/formula";

/** Made-up ledger, oldest first: the order a running sum adds in. */
const ENTRIES = [
  { date: "2026-09-05", title: "Salary", amount: 4200, currency: "brl" },
  { date: "2026-09-08", title: "Rent", amount: -2100, currency: "brl" },
  { date: "2026-09-21", title: "Groceries", amount: -640.35, currency: "brl" },
  { date: "2026-10-05", title: "Salary", amount: 4200, currency: "brl" },
  { date: "2026-10-09", title: "Domain renewal", amount: -18, currency: "usd" },
  {
    date: "2026-10-12",
    title: "Laptop repair and a replacement battery",
    amount: -5900,
    currency: "brl",
  },
  { date: "2026-11-05", title: "Salary", amount: 4200, currency: "brl" },
  { date: "2026-11-14", title: "Freelance invoice", amount: 350, currency: "usd" },
  { date: "2026-11-27", title: "Groceries", amount: -712.9, currency: "brl" },
  { date: "2026-12-05", title: "Salary", amount: 4200, currency: "brl" },
  { date: "2026-12-08", title: "Rent", amount: -2100, currency: "brl" },
  { date: "2026-12-15", title: "Flight home", amount: -1380, currency: "brl" },
] as const;

/** Only the one-currency formula names an opening balance. */
const opening = (twoCurrencies: boolean): Record<string, number> => ({
  brl: twoCurrencies ? 0 : 5000,
  usd: 0,
});

export const money = (currency: string, amount: number) =>
  formatResult({ type: "money", amounts: [{ currency, amount: amount.toFixed(2) }] }, "en-US");

/** Each entry with the balance of its own currency after it, oldest first. */
export function ledger(twoCurrencies: boolean) {
  const balances = opening(twoCurrencies);
  return ENTRIES.filter((e) => twoCurrencies || e.currency === "brl").map((entry) => {
    balances[entry.currency] = balances[entry.currency]! + entry.amount;
    return { ...entry, balance: balances[entry.currency]! };
  });
}

/** The balance at the end of each month, one series for each currency. */
export function monthly(twoCurrencies: boolean): ChartData {
  const rows = ledger(twoCurrencies);
  const keys = [...new Set(rows.map((r) => r.date.slice(0, 7)))];
  const units = twoCurrencies ? ["brl", "usd"] : ["brl"];
  return {
    by: "month",
    keys,
    series: units.map((unit) => ({
      unit,
      // A month before a currency's first entry has nothing to plot.
      values: keys.map((key) => {
        const last = rows.findLast((r) => r.currency === unit && r.date.slice(0, 7) <= key);
        if (!last) return null;
        const amount = last.balance.toFixed(2);
        return { type: "money" as const, amounts: [{ currency: unit, amount }] };
      }),
    })),
  };
}
