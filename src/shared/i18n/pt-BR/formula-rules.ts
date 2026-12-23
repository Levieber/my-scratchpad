import { type FORMULA_RULES, type ValueKind, wordKind } from "@/shared/formula-rules";

const KINDS: Record<ValueKind, string> = {
  nothing: "nada",
  num: "um número",
  money: "dinheiro",
  date: "uma data",
  text: "um texto",
  bool: "uma condição",
};

const um = (kind: string) => wordKind(KINDS, kind);

const INPUTS: Record<string, string> = {
  money: "dinheiro (usd 10)",
  number: "um número",
  date: "uma data",
  text: "um texto",
};

export const formulaRules: typeof FORMULA_RULES = {
  formulaTextOpen: () => "O texto não foi fechado",
  formulaEquals: () => "Use == para comparar, ou dê nome a um total com `Nome = fórmula`",
  formulaUnexpected: (found) => `"${found}" não era esperado aqui`,
  formulaExpected: (text, found) => `Era esperado "${text}", mas veio "${found}"`,
  formulaExpectedAtEnd: (text) => `Era esperado "${text}", mas a fórmula acabou`,
  formulaNoValue: (found) => `Era esperado um valor, mas veio "${found}"`,
  formulaNoValueAtEnd: () => "Era esperado um valor, mas a fórmula acabou",
  formulaTooDeep: () => "A fórmula tem parênteses demais, um dentro do outro",
  formulaFunction: (name) => `Não existe a função "${name}"`,
  formulaArguments: (name, least, most, given) =>
    `${name}() recebe ${least === most ? least : `de ${least} a ${most}`} argumento${most === "1" ? "" : "s"}, não ${given}`,
  formulaOption: (name, option) => `${name}() não tem a opção "${option}:"`,
  formulaMatch: () => "match: leva o nome de uma propriedade, como texto",
  formulaTotalSearch: () => "total() começa com a busca, escrita como texto",
  formulaTakesProperty: (name) => `${name}() recebe o nome de uma propriedade`,
  formulaHistoryNote: () => "history() começa com a nota, escrita como texto",
  formulaHistoryProperty: () => 'history() leva a propriedade em segundo, como texto sem ":"',
  formulaHistoryNested: () => "history() não pode ficar dentro de total() nem de outro history()",
  formulaInAggregate: (name) => `${name}() não pode ficar dentro de uma agregação`,
  formulaInHistory: (name) => `${name}() não pode ficar dentro de history()`,
  formulaAggregates: (name) => `${name}() não pode ficar dentro de outra agregação`,
  formulaTotals: () => "total() não pode ficar dentro de outro total()",
  formulaRunningNested: () =>
    "running_sum() não pode ficar dentro de uma agregação, whole(), total() ou outro running_sum()",
  formulaTotalRunning: () => "total() não pode ler uma fórmula que usa running_sum()",
  formulaManyNotes: (name) =>
    `${name}() lê muitas notas: uma fórmula por nota só pode usá-la dentro de total()`,
  formulaPerNote: (name) =>
    `"${name}" é lido nota por nota: use dentro de sum(), avg(), min(), max() ou count()`,
  formulaPerNoteCall: (name) =>
    `${name}() é lida nota por nota: use dentro de sum(), avg(), min(), max() ou count()`,
  formulaName: () =>
    "Dê à fórmula um nome de uma só palavra: `dias_restantes = days(today(), due)`",
  formulaNameTaken: (name) => `"${name}" já é o nome de uma entrada ou de uma fórmula`,
  formulaLoop: (path) => `As fórmulas leem umas às outras em círculo: ${path}`,
  formulaUnknown: (name) => `Não existe a fórmula "${name}"`,
  formulaNeedsSort: () =>
    "running_sum precisa de uma ordem. Ordene esta visualização por uma propriedade, como date.",
  formulaSortRunning: () =>
    "uma visualização não pode ser ordenada por uma soma acumulada, que depende da ordem",
  formulaRunningGroup: () =>
    "running_sum precisa da ordem do tempo: agrupe por mês (month:<propriedade>), não por prefixo",
  formulaTooLarge: () => "O número é grande demais",
  formulaDivisor: () => "O número é pequeno demais para dividir por ele",
  formulaCurrencies: (added, to) =>
    `Não é possível somar ${added} com ${to}: moedas nunca são convertidas`,
  formulaOperands: (op, left, right) => `Não é possível usar ${op} com ${um(left)} e ${um(right)}`,
  formulaDivideMoney: () => "Dividir dinheiro exige a mesma moeda, uma só, dos dois lados",
  formulaCompareMoney: () => "Só é possível comparar dinheiro de uma mesma moeda",
  formulaCompare: (left, right) => `Não é possível comparar ${um(left)} com ${um(right)}`,
  formulaNegate: (kind) => `Não é possível negar ${um(kind)}`,
  formulaNumber: () => "Aqui é preciso um número",
  formulaMixed: (name, ...kinds) => `${name}() não pode misturar ${kinds.map(um).join(" e ")}`,
  formulaRunningMixed: () => "running_sum() não pode misturar números e dinheiro",
  formulaDates: (name) => `${name}() não soma datas`,
  formulaNumberOrMoney: (name) => `${name}() recebe um número ou dinheiro`,
  formulaPercent: () =>
    "percent() recebe dois números ou dois valores da mesma moeda: escreva o segundo com a moeda (brl 5000)",
  formulaCurrencyOf: () => "currency() recebe dinheiro",
  formulaOneCurrency: () => "number() recebe dinheiro de uma só moeda",
  formulaMoneyCode: () => "money() começa com o código de uma moeda, como texto",
  formulaMoneyAmount: () => "money() recebe um número como valor",
  formulaDate: () => 'date() recebe um dia como texto: date("2026-12-31")',
  formulaTwoDates: (name) => `${name}() recebe duas datas`,
  formulaTwoTexts: (name) => `${name}() recebe dois textos`,
  formulaNext: () => "next() recebe uma data e um ciclo como texto (`monthly`, `2w`)",
  formulaCycle: (text) => `"${text}" não é um ciclo (daily, weekly, 3m…)`,
  formulaNeedsDay: (name) => `${name}() precisa saber o dia`,
  formulaHistoryDay: () =>
    'history_at() recebe uma data, "2026-12-31" ou dias a partir de hoje "-365d"',
  formulaHistoryThis: () =>
    'history("this") precisa da nota em que a fórmula está: use o id ou o título dela',
  inputLine: () => "Uma entrada é `nome | rótulo | tipo | valor`",
  inputName: () => "O nome de uma entrada tem letras, dígitos e _, sem começar por um dígito",
  inputType: (...types) => `O tipo de uma entrada é ${types.join(", ")}`,
  inputValue: (value, type) => `"${value}" não é ${INPUTS[type] ?? type}`,
};
