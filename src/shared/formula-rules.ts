// What is wrong with a formula or an input line, by name: part of `RULES` (rules.ts), apart
// because only a formula's errors use them.

/** The kinds of value a formula works with, as `params` name them. */
export type ValueKind = "nothing" | "num" | "money" | "date" | "text" | "bool";

const KINDS: Record<ValueKind, string> = {
  nothing: "nothing",
  num: "a number",
  money: "money",
  date: "a date",
  text: "text",
  bool: "a condition",
};

/** A kind in words; one this build doesn't know stays as it came. */
export const wordKind = (kinds: Record<ValueKind, string>, kind: string) =>
  Object.hasOwn(kinds, kind) ? kinds[kind as ValueKind] : kind;

const a = (kind: string) => wordKind(KINDS, kind);

export const FORMULA_RULES = {
  // Reading the text.
  formulaTextOpen: () => "The text is never closed",
  formulaEquals: () => "Use == to compare, or name a total with `Name = formula`",
  formulaUnexpected: (found: string) => `Unexpected "${found}"`,
  formulaExpected: (text: string, found: string) => `Expected "${text}" but found "${found}"`,
  formulaExpectedAtEnd: (text: string) => `Expected "${text}" but found the end`,
  formulaNoValue: (found: string) => `Expected a value but found "${found}"`,
  formulaNoValueAtEnd: () => "Expected a value but found the end",
  formulaTooDeep: () => "The formula is nested too deeply",
  // How a function is called, and where.
  formulaFunction: (name: string) => `There is no function "${name}"`,
  formulaArguments: (name: string, least: string, most: string, given: string) =>
    `${name}() takes ${least === most ? least : `${least} to ${most}`} argument${most === "1" ? "" : "s"}, not ${given}`,
  formulaOption: (name: string, option: string) => `${name}() has no "${option}:" option`,
  formulaMatch: () => "match: names a property, as text",
  formulaTotalSearch: () => "total() starts with the search, written as text",
  formulaTakesProperty: (name: string) => `${name}() takes a property's name`,
  formulaHistoryNote: () => "history() starts with the note, written as text",
  formulaHistoryProperty: () => 'history() names the property second, as text without ":"',
  formulaHistoryNested: () => "history() can't be inside total() or another history()",
  formulaInAggregate: (name: string) => `${name}() can't be inside an aggregate`,
  formulaInHistory: (name: string) => `${name}() can't be inside history()`,
  formulaAggregates: (name: string) => `${name}() can't be inside another aggregate`,
  formulaTotals: () => "total() can't be inside another total()",
  formulaRunningNested: () =>
    "running_sum() can't be inside an aggregate, whole(), total() or another running_sum()",
  formulaTotalRunning: () => "total() can't read a formula that uses running_sum()",
  formulaManyNotes: (name: string) =>
    `${name}() reads many notes: a formula for each note can use it only inside total()`,
  formulaPerNote: (name: string) =>
    `"${name}" is read note by note: use it inside sum(), avg(), min(), max() or count()`,
  formulaPerNoteCall: (name: string) =>
    `${name}() is read note by note: use it inside sum(), avg(), min(), max() or count()`,
  // A view's or a block's formulas together.
  formulaName: () => "Name a formula with one word: `days_left = days(today(), due)`",
  formulaNameTaken: (name: string) => `"${name}" is already the name of an input or a formula`,
  formulaLoop: (path: string) => `Formulas read each other in a loop: ${path}`,
  formulaUnknown: (name: string) => `There is no formula "${name}"`,
  formulaNeedsSort: () => "running_sum needs a sort. Sort this view by a property, such as date.",
  formulaSortRunning: () => "a view can't be sorted by a running sum, which depends on the order",
  formulaRunningGroup: () =>
    "running_sum needs time order: group by a month (month:<property>), not a prefix",
  // What the values are.
  formulaTooLarge: () => "The number is too large",
  formulaDivisor: () => "The number is too small to divide by",
  formulaCurrencies: (added: string, to: string) =>
    `Can't add ${added} to ${to}: currencies never convert`,
  formulaOperands: (op: string, left: string, right: string) =>
    `Can't use ${op} with ${a(left)} and ${a(right)}`,
  formulaDivideMoney: () => "Dividing money needs one and the same currency on both sides",
  formulaCompareMoney: () => "Money is compared only within one currency",
  formulaCompare: (left: string, right: string) => `Can't compare ${a(left)} with ${a(right)}`,
  formulaNegate: (kind: string) => `Can't negate ${a(kind)}`,
  formulaNumber: () => "This needs a number",
  formulaMixed: (name: string, ...kinds: string[]) => `${name}() can't mix ${kinds.join(" and ")}`,
  formulaRunningMixed: () => "running_sum() can't mix numbers and money",
  formulaDates: (name: string) => `${name}() doesn't add dates`,
  formulaNumberOrMoney: (name: string) => `${name}() takes a number or money`,
  formulaPercent: () =>
    "percent() takes two numbers or two amounts of one currency: write the second with its currency (brl 5000)",
  formulaCurrencyOf: () => "currency() takes money",
  formulaOneCurrency: () => "number() takes money of one currency",
  formulaMoneyCode: () => "money() starts with a currency code, as text",
  formulaMoneyAmount: () => "money() takes a number for the amount",
  formulaDate: () => 'date() takes a day as text: date("2026-12-31")',
  formulaTwoDates: (name: string) => `${name}() takes two dates`,
  formulaTwoTexts: (name: string) => `${name}() takes two texts`,
  formulaNext: () => "next() takes a date and a cycle as text (`monthly`, `2w`)",
  formulaCycle: (text: string) => `"${text}" is not a cycle (daily, weekly, 3m…)`,
  formulaNeedsDay: (name: string) => `${name}() needs to know the day`,
  formulaHistoryDay: () => 'history_at() takes a date, "2026-12-31" or days from today "-365d"',
  formulaHistoryThis: () =>
    'history("this") needs the note the formula is in: name it by id or title',
  // An input line.
  inputLine: () => "An input is `name | label | type | value`",
  inputName: () => "An input's name is letters, digits and _, not starting with a digit",
  inputType: (...types: string[]) => `An input's type is ${types.join(", ")}`,
  inputValue: (value: string, type: string) =>
    `"${value}" is not ${type === "money" ? "money (usd 10)" : `a ${type}`}`,
};
