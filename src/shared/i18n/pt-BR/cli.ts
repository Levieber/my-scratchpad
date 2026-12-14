import type { cli as en } from "@/shared/i18n/en/cli";

const at = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });

export const cli: typeof en = {
  notes: { one: "{n} nota", many: "{n} notas", other: "{n} notas" },
  changes: { one: "{n} alteração", many: "{n} alterações", other: "{n} alterações" },
  updatedLinks: {
    one: "links atualizados em {n} nota",
    many: "links atualizados em {n} notas",
    other: "links atualizados em {n} notas",
  },
  exported: {
    one: "{n} nota exportada para {file}",
    many: "{n} notas exportadas para {file}",
    other: "{n} notas exportadas para {file}",
  },

  date: {
    stamp: at,
    version: (iso) => `${at(iso)} (${iso})`,
    // In UTC, as the English form (the date in the timestamp) is.
    day: (iso) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" }),
  },
  ago: {
    now: "agora",
    minutes: (n) => `${n} min`,
    hours: (n) => `${n} h`,
    days: (n) => `${n} d`,
  },

  chrome: {
    /** By the heading Effect writes. */
    headings: {
      DESCRIPTION: "DESCRIÇÃO",
      USAGE: "USO",
      ARGUMENTS: "ARGUMENTOS",
      FLAGS: "OPÇÕES",
      "INHERITED FLAGS": "OPÇÕES HERDADAS",
      "GLOBAL FLAGS": "OPÇÕES GLOBAIS",
      SUBCOMMANDS: "SUBCOMANDOS",
    },
    optional: "(opcional)",
    choices: "opções",
    error: "ERRO",
    errors: "ERROS",
    globals: {
      help: "Mostra a ajuda",
      version: "Mostra a versão",
      wizard: "Inicia o assistente de um comando",
      completions: "Imprime o script de autocompletar do shell (bash, zsh, fish, powershell)",
      "log-level": "Define o nível mínimo de log",
    },
    unrecognizedFlag: (flag) => `Opção desconhecida: ${flag}`,
    inCommand: (command) => ` no comando ${command}`,
    didYouMean: "Você quis dizer?",
    duplicateFlag: (flag, parent, child) =>
      `Opção "${flag}" repetida no comando "${parent}" e no subcomando "${child}".`,
    missingFlag: (flag) => `Falta a opção obrigatória: --${flag}`,
    missingArgument: (name) => `Falta o argumento obrigatório: ${name}`,
    unexpectedArguments: (values) => `Argumentos inesperados: ${values}`,
    invalidArgument: (name, value) => `Valor inválido para o argumento <${name}>: "${value}".`,
    missingValue: (flag) => `Falta o valor da opção --${flag}.`,
    invalidFlag: (flag, value) => `Valor inválido para a opção --${flag}: "${value}".`,
    unknownSubcommand: (name) => `Subcomando desconhecido "${name}"`,
    ofCommand: (command) => ` de "${command}"`,
    expected: (what) => `Esperado: ${what}`,
    aNumber: "um número",
    givenOnce: (flag) => `A opção --${flag} só pode ser passada uma vez.`,
    omitValue: (use, flag) =>
      `Tire o valor e use ${use} sozinha para definir --${flag} como false.`,
  },

  help: {
    root: `pad — o scratchpad no terminal.

A importação mantém ids, autores, datas e histórico, então reimportar pula as notas que já existem e não muda nada.
Operadores de busca: pad ls '#launch' author:agent seo (author: human, agent ou um nome); '#status:*' qualquer valor de um prefixo, '#a|#b' uma tag ou outra, '#amount<0' ou '#due<=7d' compara uma propriedade (use aspas: < e > são do shell), '#date:this-month' um intervalo de datas, in:<id da página> ou 'in:"Título da página"' dentro de uma página, e um - na frente exclui, depois de -- para não ser lido como opção: pad ls -- -#log -author:human
Ambiente (vale mais que \`pad login\`): PAD_URL, PAD_TOKEN, PAD_AUTHOR. PAD_LANG (en, pt-BR) escolhe o idioma, senão o do sistema. PAD_NO_UPDATE_CHECK=1 desliga a verificação diária de uma versão nova.`,
    json: "Saída para programas",
    repeatable: "Pode repetir",
    author: "human, agent ou o nome de um autor",
    space: "O id da nota de um Espaço: só as notas dele; none para as que não estão em nenhum",
    parent: "O id da página em que ela fica, ou none para o topo",
    tz: "O fuso IANA em que today e 7d são lidos (America/Sao_Paulo); sem ele, o deste aparelho",
    ifMatch: "O updated_at da nota em que você se baseou: recusado se ela mudou desde então",

    status: "Mostra qual servidor está em uso",
    login: "Aponta a CLI e o MCP para um servidor (por exemplo, Railway)",
    logout: "Volta ao servidor local",
    serve: "Executa o servidor da API e da PWA",
    open: "Abre a PWA no navegador",

    add: "Cria uma nota (texto ou stdin)",
    show: "Imprime uma nota (ou uma revisão passada com --rev)",
    showRev: "Lê inteira uma revisão passada (id de `pad history`)",
    showBody: "Só o corpo em markdown, cru: pad show --body <id> | … | pad set <id>",
    append: "Acrescenta uma linha (texto ou stdin)",
    replace: "Substitui um texto exato no corpo de uma nota (tudo ou nada)",
    replaceAll: "Substitui todas as ocorrências; sem ela, old precisa aparecer exatamente uma vez",
    updateLinks:
      "Depois de mudar o título, reescreve os links [[Título antigo]] das outras notas para o novo",
    edit: "Edita o corpo no $VISUAL ou $EDITOR; recusado, com seu texto guardado, se a nota mudar nesse meio-tempo",
    set: "Muda o corpo (--body, ou --file, - para stdin), o título, as tags ou a página (--parent) de uma nota, em uma revisão",
    setBody: 'O novo corpo ("" o esvazia)',
    setFile: "Um arquivo cujo texto é o novo corpo; - o lê do stdin",
    setTag: "As tags dela, no lugar das que tem (pode repetir)",
    addTag: "Uma tag a somar às que tem (pode repetir)",
    removeTag: "Uma tag a tirar (pode repetir)",
    clearTags: "Tira todas as tags",
    rm: (days) => `Exclui uma nota: vai para Excluídas recentemente por ${days} dias (pad trash)`,

    ls: "Lista e busca; `@<visualização>` executa uma busca salva",
    lsPages: "Só as páginas: notas com outra nota dentro",
    lsSort:
      "Por uma propriedade: due, ou -due em ordem decrescente (--sort=-due); notas sem ela ficam no fim",
    lsCount: "Imprime quantas notas a busca encontra (todas as páginas), não as notas",
    tags: "Lista as tags",
    properties: "Lista as propriedades: nome, tipos, notas e valores de cada uma",
    views: "Lista, salva, renomeia ou exclui buscas salvas",
    viewsAdd: "Salva uma busca",
    viewsSet: "Muda a busca, o layout ou as opções de uma busca salva; só muda o que for passado",
    viewsSetQuery: "A nova busca",
    viewsCopy:
      'Salva uma busca de novo com outro nome; sem um, o primeiro "<nome> copy" que estiver livre',
    viewsRm: (days) => `Exclui uma busca salva: vai para Excluídas recentemente por ${days} dias`,
    viewsRename: "Renomeia uma busca salva; o nome de outra visualização é recusado",
    layout: "Como o app a mostra; padrão: a escolha de cada aparelho",
    newLayout: "Como o app a mostra; none: a escolha de cada aparelho",
    options: `As opções dos layouts em JSON, mescladas com as da visualização (RFC 7396: null tira uma chave; um groupBy com "by" substitui o dela), por exemplo '{"groupBy":{"hideNone":true}}' ou '{"groups":{"doing":{"limit":2}},"rowsBy":"space"}'`,

    history: "Lista as revisões de uma nota",
    diff: "O que mudou (padrão: a última alteração)",
    revisionId: "Id da revisão",
    isoTime: "Horário ISO",
    revert:
      "Restaura o título, o corpo e as tags de uma revisão anterior (a página continua a mesma)",
    revertRev: "Id da revisão (de `pad history`)",
    links: "Mostra quais notas apontam para uma nota (backlinks) e para quais ela aponta",

    pins: "Lista as notas fixadas",
    pin: (max) => `Fixa uma nota na página inicial (no máximo ${max})`,
    unpin: "Desafixa uma nota",

    shares: "Lista as notas compartilhadas por link",
    share:
      "Cria um link só de leitura para uma nota, que qualquer pessoa abre sem o token (o mesmo link, se ela já tiver um)",
    shareEmbeds: "Compartilha também as notas que as visualizações embutidas mostram",
    shareLinks: "Compartilha também as notas para as quais ela aponta com [[…]]",
    sharePreview:
      "Mostra o link da nota (se houver) e o que --embeds e --links compartilhariam, sem compartilhar nada",
    unshare: "Revoga o link de uma nota e os que ele trouxe com --embeds ou --links",

    spaces: "Lista os espaços (notas com a tag #space)",

    export:
      "Grava as notas, o histórico, as visualizações e as fixadas em um arquivo JSON (stdout ou arquivo)",
    exportQuery: "Busca de texto e operadores, como em `pad ls`",
    noHistory: "Deixa de fora as revisões de cada nota (um arquivo menor)",
    deleted: "Inclui as notas e visualizações em Excluídas recentemente (`pad trash`)",
    import:
      "Importa um arquivo do `pad export` (arquivo ou stdin); as notas que já existem ficam como estão",

    trash: (days) =>
      `Excluídas recentemente: notas e visualizações excluídas nos últimos ${days} dias`,
    trashRestore: "Traz de volta uma nota (pelo id) ou uma visualização (pelo nome)",
    trashPurge:
      "Exclui permanentemente uma nota ou visualização de Excluídas recentemente; ela continua nos backups até eles expirarem",

    update: "Substitui o pad pela última versão, depois de conferir que veio deste projeto",

    activity: (gap) =>
      `Lista as gravações no scratchpad em sessões (de um autor, sem pausa maior que ${gap} minutos), das mais novas para as mais antigas`,
    activitySince: "Data e hora ISO; registros a partir desse momento",
    activityTarget: "Só os registros desta nota ou visualização (id)",
    activityReviewed: "Só os registros revisados",
    activityUnreviewed: "Só os registros não revisados",
    activityCount: "Só quantos registros há",
    activityOffset: "Pula esta quantidade de registros",
    activityIds: "Ids das alterações (de `pad activity`)",
    activityShow: "O que uma alteração fez",
    activityReview: "Marca alterações como revisadas",
    activityRevert:
      "Desfaz alterações, das mais novas para as mais antigas e como você; uma alterada de novo desde então fica para você desfazer",
  },

  unreachable: (url) =>
    `Não foi possível alcançar o servidor do scratchpad em ${url}. Inicie-o com \`pad serve\` ou \`systemctl --user start scratchpad\`.`,
  timedOut: (url, seconds) => `O servidor do scratchpad em ${url} não respondeu em ${seconds} s.`,
  mayHaveWritten: "A alteração pode ou não ter sido feita: confira antes de repetir.",
  cannotReach: (url) => `Não foi possível alcançar ${url}`,
  tokenRejected: "O servidor recusou o token.",
  cantRead: (what) => `Não foi possível ler ${what}.`,
  stdin: "o stdin",
  nothingToAdd: "Nada a adicionar: passe o texto ou envie pelo stdin.",
  bodyWithJson: "--body imprime o markdown cru; --json o traz em body.",
  nothingToAppend: "Nada a acrescentar.",
  nothingToReplace: "Nada a substituir: old está vazio.",
  cantOpenEditor: (file, editor, why) =>
    `Não foi possível abrir ${file} no ${editor} (${why}); a nota não mudou.`,
  editorFailed: "O editor terminou com erro; a nota não mudou.",
  changedWhileEditing: "A nota mudou enquanto você a editava.",
  nothingSaved: (file, id) =>
    `Nada foi salvo; seu texto está em ${file}: pad set ${id} --file ${file} o coloca no lugar.`,
  oneBody: "Um corpo por vez: vieram --body e --file.",
  oneTagChange: "Passe --tag, --clear-tags ou --add-tag/--remove-tag, só um deles.",
  nothingToSet:
    "Nada a mudar: passe --body, --file (- para stdin), --title, uma opção de tag ou --parent.",
  noView: (name) => `Nenhuma visualização salva com o nome "${name}".`,
  optionsNotJson: (text) => `--options não é JSON: ${text}`,
  optionsNotObject: "--options precisa ser um objeto JSON",
  nothingToChange: "Nada a mudar: passe --query, --layout ou --options",
  notInTrash: (target) =>
    `Nada chamado "${target}" em Excluídas recentemente (pad trash lista o que há).`,
  reviewedOrNot: "Passe --reviewed ou --unreviewed, não os dois.",
  importUsage: "Uso: pad import <arquivo>, ou envie o JSON pelo stdin.",
  notJson: "Não é um JSON válido. Importe um arquivo feito pelo `pad export`.",
  fromSource: "Aqui o pad roda a partir do código-fonte; atualize com git pull.",
  updateStopped: (why) => `Atualização interrompida: ${why}`,

  isOut: (tag, url) => `Saiu o pad ${tag}: ${url} (pad update)`,
  latest: (version) => `O pad v${version} é a última versão.`,
  updated: (from, to) => `pad atualizado de v${from} → v${to}.`,
  update: {
    githubRelease: (status) => `o GitHub respondeu ${status} para a última versão`,
    githubAttestations: (status) => `o GitHub respondeu ${status} para as atestações`,
    noTag: "a última versão não tem tag",
    download: (file, status) => `ao baixar ${file}: ${status}`,
    noBundle: "uma atestação veio sem o pacote",
    noBuild: (platform, arch) => `não há versão do pad para ${platform} ${arch}`,
    noAsset: (tag, name) => `${tag} não tem ${name} ou SHA256SUMS`,
    failedAttestation: (what, why) => `${what} não passou na verificação de atestação: ${why}`,
    checksum: (name) => `${name} não confere com o SHA256SUMS`,
    noAttestation: "nenhuma atestação do fluxo de publicação deste projeto cobre o arquivo",
    badSignature: (why) => `a assinatura da atestação não é válida (${why})`,
  },

  noNotes: "(nenhuma nota)",
  noTags: "(nenhuma tag)",
  noProperties: "(nenhuma propriedade)",
  noViews: "(nenhuma visualização)",
  noPins: "(nenhuma nota fixada)",
  noSpaces: "(nenhum espaço)",
  noShares: "(nenhuma nota compartilhada)",
  noActivity: "(nenhuma atividade)",
  noChanges: "(nenhuma alteração)",
  trashEmpty: "(não há nada em Excluídas recentemente)",
  noneListed: "(nenhuma)",
  pinned: "[fixado]",
  reviewed: "[revisado]",
  under: (n) => `+${n} dentro`,
  parentOf: (id) => `dentro de ${id}`,
  by: (author) => `por ${author}`,
  updatedAt: (when) => `atualizada em ${when}`,
  revision: (id) => `rev ${id}`,
  noteFields: { title: "título", tags: "tags" },
  reachable: "no ar",
  unreachableShort: "INACESSÍVEL",
  tokenSet: "(com token)",
  as: (who) => `como ${who}`,
  tokenPrompt: "Token (deixe em branco se não houver):",
  nowUsing: (url, path) => `Agora usando ${url} (salvo em ${path})`,
  backToLocal: "De volta ao servidor local.",
  unchanged: "sem alterações",
  movedNote: (id, days) =>
    `${id} movida para Excluídas recentemente por ${days} dias (pad trash restore ${id} a traz de volta)`,
  movedView: (name, days) =>
    `${name} movida para Excluídas recentemente por ${days} dias (pad trash restore "${name}" a traz de volta)`,
  saved: (name, query) => `salva ${name}: ${query}`,
  renamed: (from, to) => `${from} renomeada para ${to}`,
  linkedFrom: "Apontam para ela:",
  linksHeading: "Links:",
  noNoteYet: "nota ainda não existe",
  pinnedNote: (id) => `${id} fixada`,
  unpinnedNote: (id) => `${id} desafixada`,
  unsharedNote: (id) => `${id} deixou de ser compartilhada`,
  with: (via) => `(junto com ${via})`,
  embeds: "embute",
  links: "aponta",
  alreadyShared: "já compartilhada",
  notSharedYet: "ainda não compartilhada",
  notShared: "(não compartilhada)",
  restored: (label) => `${label} restaurada`,
  purged: (label) => `${label} excluída permanentemente (continua nos backups até eles expirarem)`,
  deletedOn: (deleted, gone) => `(excluída em ${deleted}, some em ${gone})`,
  viewDeletedOn: (deleted, gone) => `(visualização, excluída em ${deleted}, some em ${gone})`,
  reviewedChange: (name) => `revisada: ${name}`,
  revertedChange: (name) => `revertida: ${name}`,
  needsHand: (name) => `precisa de você: ${name}`,
  sessionRange: (from, to) => `de ${from} até ${to}`,
  withHistory: " com o histórico",
  olderServer:
    "este servidor é antigo e não tem arquivo de exportação: só as notas são transferidas, sem histórico, visualizações nem fixadas",
  imported: (created, skipped) => `criadas ${created}, puladas ${skipped} que já existiam`,
  tallies: { views: "visualizações", pins: "fixadas", activity: "atividade" },
  failed: (n) => `falharam ${n}`,
};
