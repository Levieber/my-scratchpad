import { MAX_PINS } from "@/modules/notes/domain/pins";
import type { Dictionary } from "@/shared/i18n/en";

import { activity } from "./activity";
import { rules } from "./rules";
import { web } from "./web";

const errors: Dictionary["errors"] = {
  invalidJson: "O corpo da requisição não é um JSON válido",
  invalidBody: "O corpo da requisição tem o formato errado",
  unsupportedMediaType: "Tipo de conteúdo não suportado",
  emptyNote: "Informe um corpo ou um título",
  emptyAppend: "Informe o texto a acrescentar",
  invalidParam: "Um parâmetro da consulta tem o formato errado",
  unauthorized: "Token ou sessão ausente ou inválido",
  forbidden: "Um navegador conectado só altera dados pelas páginas deste servidor",
  sessionNotFound: "Nenhuma sessão conectada tem este id",
  grantNotFound: "Nenhum app conectado tem este id",
  redirectNotFound: "Nenhum endereço de redirecionamento confiável tem este id",
  tokenNotFound: "Nenhum token de acesso pessoal tem este id",
  inviteNotFound: "Link de convite não encontrado ou revogado",
  inviteExpired: "Este link de convite expirou ou já foi usado",
  resetNotFound: "Link de redefinição de senha não encontrado ou não mais válido",
  resetExpired: "Este link de redefinição de senha expirou ou já foi usado",
  usernameTaken: "Esse nome de usuário já está em uso",
  setupClosed: "A configuração inicial já foi concluída",
  userNotFound: "Usuário não encontrado",
  lastAdmin: "Não é possível remover o último administrador ativo",
  tooManyRequests: "Muitas tentativas; tente novamente mais tarde",
  invalidAuthorization:
    "O pedido de acesso do app não é válido (a mensagem diz o que há de errado)",
  noteNotFound: "Nota não encontrada",
  noteExists: "Já existe uma nota com este id",
  noteChanged: "A nota mudou desde a versão do If-Match; busque-a de novo e junte as mudanças",
  matchNotFound: "O texto antigo de uma edição não está na nota; nada foi mudado",
  ambiguousMatch:
    "O texto antigo de uma edição aparece mais de uma vez na nota; acrescente contexto ou envie replace_all: true",
  sectionNotFound: "A nota não tem seção com esse nome; a estrutura dela lista todas",
  revisionNotFound: "Revisão não encontrada",
  activityNotFound: "Nenhum registro de atividade tem este id; nada foi mudado",
  ambiguousTemplate: "Mais de um modelo tem esse título; use o id do que você quer",
  recurringNotFound:
    "Nenhum modelo ativo tem um every: (ciclo) e um next: (data) legíveis, então não é uma nota recorrente",
  recurringTargetMissing:
    "O into: da nota recorrente não nomeia nenhuma página ativa, então não há onde criar a nota",
  templateNotFound: "Nenhuma nota com kind:template tem esse id ou título",
  viewNotFound: "Visualização não encontrada",
  viewExists: "Já existe uma visualização com este nome",
  viewNameInTrash:
    "Uma visualização na lixeira tem este nome: restaure-a, ou exclua-a permanentemente para usar o nome",
  invalidParent:
    "A página precisa ser uma nota que existe, e não a própria nota nem uma página dentro dela",
  invalidLayout: "Layout desconhecido",
  invalidViewOptions: "As opções de uma visualização têm o formato errado",
  pinLimit: `No máximo ${MAX_PINS} notas podem ser fixadas; desafixe uma antes`,
  shareNotFound: "Nada é compartilhado neste link: ele foi revogado, ou a nota foi excluída",
  shareExposed:
    "Servidores podem ter registrado o segredo deste link, então ele não pode virar privado: renove o link",
  invalidImport: "O arquivo não é uma exportação, ou uma parte dele tem o formato errado",
  invalidFormula: "Uma fórmula não pôde ser lida ou calculada",
  unsupportedFormat: "O arquivo é de uma versão mais nova que a que este servidor lê",
  noteTooLarge: "A nota passaria do tamanho máximo; nada foi mudado",
  payloadTooLarge: "O corpo da requisição é maior do que este servidor aceita",
  backupNotFound: "Nenhum backup tem este nome",
  backupsDisabled: "Os backups não estão configurados neste servidor",
  backupsUnavailable: "Não é possível acessar o bucket de backups agora",
  fileNotFound: "Arquivo não encontrado",
  fileExists: "Outro arquivo tem este id",
  fileInUse: "Uma nota ainda usa este arquivo: tire-o da nota primeiro",
  fileTooLarge: "O arquivo é maior do que este servidor aceita",
  fileTypeRefused: "Este tipo de arquivo não pode ser anexado",
  fileQuotaReached: "Não há espaço para este arquivo",
  imageUnreadable: "Não foi possível ler a imagem como PNG, JPEG, WebP ou GIF",
  emptyFile: "O arquivo está vazio",
  uploadNotFound: "Nenhum envio em andamento tem este id",
  uploadIncomplete: "Ainda faltam partes do arquivo",
  uploadDamaged: "As partes não formam o arquivo anunciado: envie-as de novo",
  filesDisabled: "O envio de arquivos não está configurado neste servidor",
  filesUnavailable: "Não é possível acessar os arquivos agora",
  docsPageNotFound: "Nenhuma página de documentação tem este nome",
  componentNotFound: "Nenhum componente tem este nome",
  notFound: "Este endpoint não existe",
  methodNotAllowed: "Método não permitido",
  internal: "Erro interno",
  unavailable: "O banco de dados está inacessível",
};

export const ptBR: Dictionary = { lang: "pt-BR", errors, rules, activity, web };
