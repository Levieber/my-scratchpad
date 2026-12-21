import { MAX_PINS } from "@/shared/pins";
import { LEGACY_KINDS } from "@/shared/reference";
import type { RULES } from "@/shared/rules";
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME_MAX, USERNAME_MIN } from "@/shared/users";

export const rules: typeof RULES = {
  id: () => "id precisa ter de 8 a 64 letras, dígitos, '-' ou '_'",
  title: () => "title precisa ser um texto",
  body: () => "body precisa ser um texto",
  tags: () => "tags precisa ser uma lista de textos",
  author: () => "author precisa ser um texto",
  created_at: () => "created_at precisa ser uma data",
  updated_at: () => "updated_at precisa ser uma data",
  revisions: () =>
    "revisions precisa ser uma lista de {title, body, tags, kind, author, updated_at}",
  parent_id: () => "parent_id precisa ser o id de uma nota ou null",
  deleted_at: () => "deleted_at precisa ser uma data ou null",
  layout: () => "layout precisa ser um texto ou null",
  options: () => "options precisa ser um objeto",
  pinned_at: () => "pinned_at precisa ser uma data",
  action: () => "action precisa ser uma ação de atividade conhecida",
  target: () => "target precisa ser um texto",
  detail: () =>
    "detail precisa ser null ou um objeto {revision_index, previous_parent_id, previous, via}",
  reviewed_at: () => "reviewed_at precisa ser uma data ou null",
  notAnObject: () => "era esperado um objeto JSON",
  notANote: () => "não é um objeto de nota",
  notAnActivity: () => "não é um objeto de atividade",
  kind: () => `kind precisa ser um destes: ${LEGACY_KINDS.join(", ")}`,
  noteEmpty: () => "precisa de um corpo ou um título",
  viewId: () => "id precisa ser um texto",
  viewNameQuery: () => "name e query precisam ser textos não vazios",
  pinNoteId: () => "note_id precisa ser um texto",
  noteMissing: () => "nenhuma nota tem este id",
  pinsFull: () => `o limite de ${MAX_PINS} notas fixadas foi atingido`,
  parentSelf: () => "Uma nota não pode ficar dentro dela mesma",
  parentMissing: (id) => `Nenhuma nota tem o id ${id}`,
  parentLoop: () => "Essa página já está dentro desta nota",
  noteList: () => "notes precisa ser uma lista",
  viewList: () => "views precisa ser uma lista",
  pinList: () => "pins precisa ser uma lista",
  activityList: () => "activity precisa ser uma lista",
  notArchive: () => "Era esperado um arquivo feito por `pad export`: uma exportação ou uma lista.",
  wrongFormat: (format) =>
    `Não é um arquivo ${format}: o campo format está faltando ou está errado.`,
  badVersion: () => "A versão do arquivo precisa ser um número inteiro.",
  newerVersion: (version, newest) =>
    `Este arquivo é da versão ${version}; este servidor lê até a versão ${newest}. Atualize o servidor, ou exporte de novo de um que escreva uma versão que ele leia.`,
  tooLarge: (bytes) => `A importação é maior do que este servidor aceita (${bytes} bytes)`,
  credentialsType: () => "username e password precisam ser textos",
  credentialsRequired: () => "Informe usuário e senha",
  setupTokenType: () => "setup_token precisa ser um texto",
  usernameFormat: () =>
    `O usuário precisa ter de ${USERNAME_MIN} a ${USERNAME_MAX} caracteres (letras, números, pontos, sublinhados ou hifens)`,
  passwordLength: () => `A senha precisa ter de ${PASSWORD_MIN} a ${PASSWORD_MAX} caracteres`,
};
