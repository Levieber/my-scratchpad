// The registries' English texts in Portuguese: components, search operators, special tags and
// formula functions. Names,
// values and examples aren't translated. `REVIEWED` holds the hash of the English each group was
// last compared with, so a changed text fails test/modules/docs/server/manual.test.ts until it is read again.
import type { ComponentName } from "@/modules/blocks/domain/components";
import type { FunctionName } from "@/modules/formulas/domain/formula";
import { RANGES } from "@/modules/properties/domain/properties";
import type { SpecialTag } from "@/modules/properties/domain/special-tags";
import { asCode, type OperatorExample } from "@/modules/search/domain/search-operators";

type ComponentText = {
  summary: string;
  fields: Readonly<Record<string, string>>;
  /** The titles of its examples, in order. */
  examples: readonly string[];
};

const TZ =
  "Fuso horário IANA em que as datas relativas de `query` são lidas, igual para quem é dono e para quem visita.";

export const COMPONENTS: Record<ComponentName, ComponentText> = {
  "pad-view": {
    summary:
      "Mostra ao vivo as notas de uma busca ou de uma visualização salva, em qualquer layout (list, grid, table, board, sections, pages). Usa TOML por padrão; blocos v1, com `key: value`, continuam funcionando.",
    fields: {
      query:
        "Busca com operadores (`#tag`, `author:`, `in:`, comparações de propriedades). É preciso ter `query` ou `view`. Ponha entre aspas valores que tenham `#`.",
      view: "Nome de uma visualização salva (maiúsculas e minúsculas não importam). É preciso ter `query` ou `view`.",
      layout: "Layout em que as notas aparecem.",
      limit: "Máximo de notas mostradas (1–50).",
      group:
        'Agrupamento do quadro ou das seções: um prefixo de tag (como `"status:"`), `"tags"`, `"checklist"` ou `"month(<propriedade de data>)"` para um grupo por mês, começando pelo mais recente.',
      columns: "Valores ou tags das colunas do quadro ou das seções, em ordem.",
      none: "Esconde ou mostra a coluna das notas sem grupo, no quadro ou nas seções.",
      sort: 'Ordem das notas, em qualquer layout: `"<nome>"` ou `"<nome> desc"`, em que o nome é uma coluna da tabela (title, tags, author, progress, updated), uma propriedade como `due`, ou `abs(<propriedade>)` para o tamanho de um número ou valor em dinheiro.',
      rows: 'Linhas do quadro: `"space"` para uma faixa por Space, ou `"none"` para tirar as da visualização salva.',
      groups:
        "Regras de cada grupo, pelo nome dele (`[groups.doing]`), com os inteiros positivos opcionais `limit` (limite de itens em andamento) e `latest` (mostra os N mais recentes).",
      properties:
        'Propriedades mostradas, em ordem: uma coluna cada na tabela, um valor com rótulo nos cartões e linhas (como `["date", "amount"]`). Substitui as da visualização salva.',
      table_columns:
        "Colunas da tabela além das propriedades, na ordem de sempre; o título sempre aparece. Sem o campo, aparecem todas (title, tags, author, progress, updated). Substitui as da visualização salva.",
      table_narrow:
        "Como a tabela aparece onde não cabe, como no celular: em lista, rolando para o lado, ou com cada linha empilhada. Substitui o da visualização salva.",
      highlight:
        'Regras que destacam o valor de uma propriedade (`[[highlight]]`), cada uma com `when` (uma comparação como na busca: `"due<today"`, `"due<=3d"`, `"amount>1000"`; a propriedade dela é o valor destacado e aparece mesmo fora de `properties`), `tone` (`"danger"`, `"warning"` ou `"success"`), `label` (a palavra ao lado do valor) e, se quiser, `style` (`"chip"`, o padrão, ou `"text"`) e `icon` (`"calendar"`, `"clock"`, `"alert"`, `"check"` ou `"flag"`; datas ganham um calendário por padrão). Vale a primeira regra que o valor cumpre; notas em um grupo "done" nunca são destacadas. Substitui as da visualização salva.',
      totals:
        'Totais sobre todas as notas que a busca encontra, não só as mostradas: linhas `Nome = fórmula` (`["Spent = abs(sum(amount))", "Bills = count()"]`, a página `formulas`). A tabela os mostra no rodapé; o quadro e as seções, em cada grupo e no geral. O dinheiro mantém a moeda. Substitui os da visualização salva.',
      formulas:
        'Valores calculados para cada nota, linhas `nome = expressão` (`["days_left = days(today(), due)"]`, a página `formulas`): leem propriedades, os valores de `pad-input` da nota e as fórmulas anteriores, aparecem como colunas e valores nos cartões quando `properties` lista seus nomes, podem ordenar as notas e ser somados por totais (`sum(days_left)`). Substitui as da visualização salva.',
      tz: 'Fuso horário IANA (`"America/Sao_Paulo"`) em que as datas relativas do bloco (`today`, `this-month`) são lidas, para que quem é dono e quem visita uma página compartilhada vejam o mesmo período. Sem ele, vale o fuso de cada leitor (UTC quando não há um).',
    },
    examples: [
      "Lista filtrada",
      "Quadro por status com limites por grupo",
      "Tabela com colunas de propriedades e prazos destacados",
    ],
  },
  "pad-stat": {
    summary: "Mostra, com um rótulo, quantas notas uma busca encontra.",
    fields: {
      label: "Rótulo curto acima do número.",
      query:
        'Busca cujas notas são contadas. Ponha entre aspas valores que tenham `#` (como `query = "#launch #status:todo"`).',
    },
    examples: ["Quantas tarefas estão abertas"],
  },
  "pad-total": {
    summary:
      "Um cartão com um total (uma fórmula, a página `formulas`) sobre todas as notas que uma busca encontra; com `group`, um valor por grupo. Em uma página compartilhada, só as notas compartilhadas contam.",
    fields: {
      query: "Busca cujas notas são somadas. Ponha entre aspas valores que tenham `#`.",
      total:
        'Uma linha `Nome = fórmula` (`"Spent = abs(sum(amount))"`). O dinheiro mantém a moeda: uma soma com várias mostra um valor para cada.',
      label: "Título do cartão; sem ele, o nome do total.",
      group:
        'Um valor por grupo: um prefixo de tag terminado em `:` (`"category:"`), ou `"month(<propriedade de data>)"`, começando pelo mês mais recente.',
      tz: TZ,
    },
    examples: ["Gastos do mês por categoria"],
  },
  "pad-progress": {
    summary:
      "Uma meta em forma de barra: um total atual sobre uma busca diante de um alvo, com os dois valores e a porcentagem. O dinheiro mantém a moeda. Em uma página compartilhada, só as notas compartilhadas contam.",
    fields: {
      label: "Qual é a meta (`Emergency fund`).",
      query: "Busca cujas notas formam o valor atual. Ponha entre aspas valores que tenham `#`.",
      current:
        'Uma linha `Nome = fórmula` que diz quanto já foi alcançado (`"Saved = sum(amount)"`), como em `pad-total`.',
      target:
        'O alvo: um valor (`"5000"`, `"brl 5000"`) ou uma fórmula sobre outra busca (`\'total("#budget", sum(limit))\'`), na mesma moeda de `current`.',
      unit: "O que os números contam (`books`), exibido depois do alvo.",
      tz: TZ,
    },
    examples: ["Economias diante de uma meta", "Livros lidos diante da meta do ano"],
  },
  "pad-history": {
    summary:
      "Uma tabela de como uma propriedade mudou ao longo das revisões de uma nota (um preço, um aluguel): cada valor com data, mudança e autor. Em uma página compartilhada, só aparecem os valores de uma nota compartilhada, sem autores.",
    fields: {
      property: "A propriedade acompanhada (`rent` para tags como `rent:brl2000`).",
      from: 'De quem é o histórico: `"this"` (a nota que contém o bloco), ou o id ou título de outra nota. O corpo de um modelo recorrente é copiado para as notas que ele cria; por isso, ponha um bloco sobre um modelo em outra página.',
      date: "Uma propriedade que dá a data de cada mudança (`effective`); sem ela, vale o dia em que a mudança foi salva.",
      since:
        'O primeiro dia mostrado: `"YYYY-MM-DD"`, ou `"this-week"`, `"this-month"`, `"last-month"`, `"this-year"`.',
      until: "O último dia mostrado, como em `since`; um período conta até o fim dele.",
      author: 'Só as mudanças deste autor (`"schedule"` para as de uma nota recorrente).',
      order: "Da mais recente à mais antiga (`desc`) ou o contrário.",
      limit: "Máximo de linhas mostradas (1–500).",
      tz: "Fuso horário IANA em que os dias são lidos, igual para quem é dono e para quem visita; sem ele, o de cada leitor.",
      label: "Título da tabela; sem ele, o nome da propriedade.",
    },
    examples: ["Quanto o aluguel já custou"],
  },
  "pad-chart": {
    summary:
      "Barras ou uma linha sobre os grupos de um total (`query` + `total` + `group`), ou sobre como uma propriedade mudou nas revisões de uma nota (`property`): um gráfico para cada moeda, sem conversão, com os números também em uma tabela. Em uma página compartilhada, só as notas compartilhadas contam.",
    fields: {
      query: "A busca cujas notas são somadas (com `total` e `group`).",
      total: "`Nome = fórmula`, como em `pad-total`.",
      group:
        'O que cada barra ou ponto representa: um prefixo de tag (`"category:"`) ou o mês de uma propriedade de data (`"month:date"`).',
      property:
        "No lugar de `query`, `total` e `group`: a propriedade cujo histórico vira gráfico (as 500 mudanças mais recentes).",
      from: "De quem é o histórico, como o `from` de `pad-history`.",
      date: "A propriedade que dá a data de cada ponto de um histórico.",
      since: 'Um histórico a partir deste dia ou período (`"2026-01-01"`, `"this-year"`).',
      until: "Um histórico até este dia ou período.",
      kind: "`bar` para um total e `line` para um histórico, se não for dito.",
      tz: "Um fuso horário IANA para as datas que a busca ou o histórico leem.",
      label: "O título do gráfico.",
    },
    examples: ["Gastos por categoria", "Um aluguel ao longo do tempo"],
  },
  "pad-form": {
    summary:
      "Um formulário que transforma cada envio em uma nota: respostas `number`, `money`, `date`, `choice` e `email` viram tags de propriedade (`amount:brl-42.50`), e respostas `text` e `long` vão para o corpo em linhas `**Rótulo:** valor`. A entrada é uma nota comum, então as visualizações a listam e somam. Aparece para quem pode escrever; em uma página compartilhada, é lido como um bloco de código.",
    fields: {
      field:
        'As perguntas, um `[[field]]` para cada: `name` (o nome da propriedade), `label`, `type` (`"text"`, `"long"`, `"number"`, `"money"`, `"date"`, `"choice"` ou `"email"`), `required`, `default` (`"today"` para uma data), `choices` (para uma escolha) e `currency` (a moeda de uma resposta em dinheiro que não diz a sua).',
      into: 'Para onde vão as entradas: `"this"` (sob a nota que contém o formulário), ou o id ou título de uma página.',
      tags: "Tags que toda entrada recebe.",
      title:
        "O nome do campo de texto cuja resposta é o título da entrada; sem ele, o título é a primeira linha da entrada.",
      button: "O texto do botão de envio (Add, se não for dito).",
    },
    examples: ["Adicionar uma transação"],
  },
  "pad-input": {
    summary:
      "Um valor digitado na nota, mostrado como um campo: todo `pad-view` e `pad-total` da nota (e suas fórmulas) o lê pelo `name`. Editar o campo reescreve o `value` na nota, então ele mantém seu histórico e os agentes o veem. Uma página compartilhada calcula com ele, mas não mostra o campo.",
    fields: {
      name: "Uma palavra (letras, dígitos, `_`) pela qual as fórmulas o leem.",
      kind: "O que ele guarda (nos itens de uma linha, `type` já é o nome do componente).",
      label: "O rótulo do campo; sem ele, o nome.",
      value: 'O valor: `"5.40"`, `"usd 10"`, `"2026-12-31"` ou texto; vazio conta como nada.',
    },
    examples: ["Uma taxa de câmbio que as visualizações da nota usam para converter"],
  },
  "pad-row": {
    summary: "Põe componentes lado a lado em telas largas e os empilha no celular.",
    fields: {
      items:
        'Lista de componentes (`[[items]]`). Cada item define `type` (`"pad-stat"`, `"pad-total"`, `"pad-progress"`, `"pad-history"`, `"pad-chart"`, `"pad-view"` ou `"pad-input"`, que põe vários campos em uma linha) e os campos TOML daquele componente. Não pode conter outro `pad-row`.',
    },
    examples: ["Cartões de números lado a lado"],
  },
};

export const RULES: readonly string[] = [
  "Escreva os blocos de componente em TOML, dentro de blocos de código cercados (por exemplo ```pad-view, ```pad-stat ou ```pad-row).",
  'Em TOML, `#` começa um comentário: ponha entre aspas textos que tenham `#` (por exemplo `query = "#todo"`).',
  "Componentes são dados que o aplicativo mostra: sem scripts, HTML, estilos próprios ou endereços externos.",
  "Blocos sem versão usam o formato mais recente do componente (TOML); blocos `pad-view` com `key: value` continuam funcionando.",
  "Um nome de componente desconhecido, ou uma versão mais nova escrita no bloco (`vN`), aparece como um bloco de código comum.",
];

export const OPERATORS: Record<OperatorExample, string> = {
  "#todo": "notas com esta tag; escreva várias para exigir todas",
  "#urgent|#today": "notas com uma das tags",
  "#status:*": "qualquer valor de uma propriedade",
  "#pages>=300":
    "uma propriedade comparada (`<`, `<=`, `>`, `>=`) com um número, que vale para dinheiro em qualquer moeda",
  "#amount<brl-100": "comparada com um valor em dinheiro, só naquela moeda",
  "#due<2026-12-20": "comparada com uma data",
  "#due<today": "antes de hoje: o que está atrasado",
  "#due<=7d": "até sete dias a partir de hoje; `-7d` é sete dias atrás",
  "#date:this-month": `uma data em um período: ${asCode(RANGES)}`,
  "#abs(amount)>=100":
    "um número ou valor em dinheiro pelo tamanho, sem olhar o sinal; aqui `=` também funciona",
  'in:"Project X"': "as notas sob uma página, em qualquer nível, pelo título ou id da página",
  "author:human":
    "quem criou a nota: `human`, `agent` (qualquer um que não seja a pessoa) ou um nome",
  "client:mcp": "o cliente pelo qual foi criada, como `pwa`, `pad` ou `mcp`",
  "caller:claude-code": "o programa que a criou",
  "model:claude-opus-5-5": "o modelo de IA que a criou",
  "-#log": "sem uma tag, ou sem a condição de uma propriedade",
  "-author:human": "que não são deste autor",
  "-client:mcp": "que não vieram deste cliente",
  "-caller:claude-code": "que não vieram deste programa",
  "-model:claude-opus-5-5": "que não vieram deste modelo",
};

export const TAGS: Record<SpecialTag, string> = {
  "kind:space": "faz da nota um Space, uma área principal listada na página inicial",
  "kind:records":
    "faz dela uma página de registros: as notas sob ela ficam fora das listas do dia a dia, e uma busca ou a própria página ainda as encontra",
  "kind:template": "faz dela um modelo a partir do qual novas notas podem começar",
  "every:":
    "em um modelo, de quanto em quanto tempo ele cria uma nota: `daily`, `weekly`, `monthly`, `yearly`, ou um número e uma unidade (`3d`, `2w`, `6m`, `2y`)",
  "next:": "em um modelo com `every:`, a data da próxima nota (`next:2026-12-31`)",
  "until:": "a última data em que a recorrência cria uma nota",
  "tz:": "o fuso horário em que as datas da recorrência são lidas (`tz:america/sao_paulo`)",
  "into:": "a página sob a qual as notas da recorrência são criadas, pelo id ou título",
  "anchor:":
    "o dia do mês em que a recorrência começou, escrito pelo servidor quando um mês mais curto a adiantou; deixe como está",
};

export const FUNCTIONS: Record<FunctionName, string> = {
  sum: "a soma de `x` nas notas (0 quando não há nenhuma), uma para cada moeda",
  avg: "a média; nada quando não há notas",
  min: "o menor número, data, ou valor em dinheiro de uma moeda",
  max: "o maior número, data, ou valor em dinheiro de uma moeda",
  count: "quantas notas existem, ou quantas cumprem a condição `c`",
  round: "`x` com `n` casas decimais",
  abs: "`x` sem o sinal",
  percent: "`a` como porcentagem de `b`; com dinheiro, os dois precisam de moeda",
  if: "`a` quando `c` vale, senão `b`, ou nada sem `b`",
  whole: "`x` em todas as notas da busca, seja qual for o grupo",
  total:
    "`x` em outra busca `q`; com `match`, só nas notas cuja propriedade `p` é igual à do grupo (ou, na fórmula de uma nota, à da nota)",
  currency: "o código da moeda de um valor em dinheiro, como texto",
  number: "um valor em dinheiro como número; um número fica como está",
  money: "o número `n` como dinheiro daquela moeda",
  today: "o dia de hoje",
  date: "um dia escrito como texto",
  days: "os dias de `a` até `b`, negativo quando `b` vem antes",
  months: "os meses completos de `a` até `b`",
  sqrt: "a raiz quadrada; nada para um número negativo",
  pow: "`x` elevado a `n`",
  iferror: "`x`, ou `other` quando `x` não pode ser calculado",
  periods: "quantos períodos crescendo a `rate` (`0.05` é 5%) levam `start` até `goal`",
  contains: "se o texto `a` contém `b`, sem diferenciar maiúsculas",
  same: "se dois textos são iguais, sem diferenciar maiúsculas",
  next: "a primeira data, de hoje em diante, de uma série que começa em `date`: `daily`, `weekly`, `monthly`, `yearly`, ou um número e uma unidade (`3d`, `2w`, `6m`, `2y`)",
  running_sum: "a soma de `x` até aqui, em ordem, a partir de `start`: um saldo",
  history_first: "o primeiro valor que a propriedade `p` recebeu",
  history_prev: "o último valor de `p` diferente do atual",
  history_at: 'o valor de `p` no fim de um dia: uma data, ou dias a partir de hoje (`"-365d"`)',
  history_count: "quantas vezes `p` recebeu um valor",
  history_distinct: "quantos valores diferentes `p` já teve",
  history:
    "`x` sobre as mudanças de uma propriedade de uma nota, cada uma com `value`, `delta` e `date`; a nota é um id, um título, ou `this`",
};

export const REVIEWED: Record<
  ComponentName | "rules" | "operators" | "tags" | "functions",
  string
> = {
  "pad-view": "7dbf2a32598d",
  "pad-stat": "a2ac4587a79c",
  "pad-total": "2d4326e93b18",
  "pad-progress": "86097cb0cfff",
  "pad-history": "6a3fde521ef2",
  "pad-chart": "17fc65f77c05",
  "pad-form": "a4219409b2f5",
  "pad-input": "a4eed6d1a72b",
  "pad-row": "d85d86bc26f1",
  rules: "6f4f2c1964b5",
  operators: "22efbb96b168",
  tags: "14fa4d26011e",
  functions: "a4a86ca8fc98",
};
