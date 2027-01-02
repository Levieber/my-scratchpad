export type EntryStatus = "pending" | "cleared" | "reconciled";

export type LedgerEntry = {
  id: string;
  date: string;
  what: string;
  category: "food" | "home" | "transport" | "salary" | "software";
  account: "checking" | "card";
  currency: "BRL" | "USD";
  amount: number;
  status: EntryStatus;
  author: "You" | "schedule" | "claude-code";
};

export const INITIAL_ENTRIES: LedgerEntry[] = [
  {
    id: "f1",
    date: "2027-05-01",
    what: "Monthly salary",
    category: "salary",
    account: "checking",
    currency: "BRL",
    amount: 7200,
    status: "reconciled",
    author: "You",
  },
  {
    id: "f2",
    date: "2027-05-02",
    what: "Rent — May 2027",
    category: "home",
    account: "checking",
    currency: "BRL",
    amount: -2450,
    status: "reconciled",
    author: "schedule",
  },
  {
    id: "f3",
    date: "2027-05-04",
    what: "Neighborhood market groceries & cleaning supplies",
    category: "food",
    account: "card",
    currency: "BRL",
    amount: -412.8,
    status: "cleared",
    author: "You",
  },
  {
    id: "f4",
    date: "2027-05-06",
    what: "Cloud hosting invoice (USD)",
    category: "software",
    account: "card",
    currency: "USD",
    amount: -24,
    status: "cleared",
    author: "claude-code",
  },
  {
    id: "f5",
    date: "2027-05-08",
    what: "Metro & regional bus pass",
    category: "transport",
    account: "checking",
    currency: "BRL",
    amount: -185,
    status: "cleared",
    author: "You",
  },
  {
    id: "f6",
    date: "2027-05-10",
    what: "Coffee beans & bakery",
    category: "food",
    account: "checking",
    currency: "BRL",
    amount: -68.5,
    status: "pending",
    author: "You",
  },
];

export const BUDGETS: Record<string, number> = {
  food: 900,
  home: 2800,
  transport: 350,
  software: 250,
};

export const BRL = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
});

export const entryInBrl = (entry: LedgerEntry, usdRate: number) =>
  entry.currency === "USD" ? entry.amount * usdRate : entry.amount;
