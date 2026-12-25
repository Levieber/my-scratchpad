import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
} from "@/modules/access/domain/users";
import { MAX_PINS } from "@/modules/notes/domain/pins";
import { oneOf, type USER_RULES } from "@/shared/domain/rules";

export const rules: typeof USER_RULES = {
  noteEmpty: () => "precisa de um corpo ou um título",
  noteMissing: () => "nenhuma nota tem este id",
  pinsFull: () => `o limite de ${MAX_PINS} notas fixadas foi atingido`,
  parentSelf: () => "Uma nota não pode ficar dentro dela mesma",
  parentMissing: (id) => `Nenhuma nota tem o id ${id}`,
  parentLoop: () => "Essa página já está dentro desta nota",
  notArchive: () => "Era esperado um arquivo feito por `pad export`: uma exportação ou uma lista.",
  wrongFormat: (format) =>
    `Não é um arquivo ${format}: o campo format está faltando ou está errado.`,
  newerVersion: (version, newest) =>
    `Este arquivo é da versão ${version}; este servidor lê até a versão ${newest}. Atualize o servidor, ou exporte de novo de um que escreva uma versão que ele leia.`,
  tooLarge: (bytes) => `A importação é maior do que este servidor aceita (${bytes} bytes)`,
  fileTooLarge: (bytes) => `Um arquivo pode ter no máximo ${bytes} bytes`,
  imagePixels: (millions) => `Uma imagem pode ter no máximo ${millions} milhões de pixels`,
  fileQuota: (bytes) => `Seus arquivos passariam dos ${bytes} bytes que você tem`,
  fileBytesMissing: (name) =>
    `O arquivo de exportação cita “${name}” sem o conteúdo, que não está neste servidor`,
  filesOff: (name) => `Este servidor não guarda arquivos, então “${name}” ficou de fora`,
  filesDown: (name) =>
    `O servidor não conseguiu acessar “${name}” agora: importe o mesmo arquivo de novo mais tarde`,
  notAFile: () => "Não é um arquivo que este servidor possa guardar: faltam id, nome ou sha256",
  fileList: () => "files precisa ser uma lista",
  fileType: (...endings) =>
    `Este tipo de arquivo não pode ser anexado; use ${oneOf(endings, "ou")}`,
  filePart: () => "O arquivo não tem essa parte",
  filePartSize: (bytes) => `Esta parte do arquivo precisa ter ${bytes} bytes`,
  newUpload: () => "Um envio precisa de id, nome, tamanho em bytes e sha256",
  credentialsRequired: () => "Informe usuário e senha",
  usernameFormat: () =>
    `O usuário precisa ter de ${USERNAME_MIN} a ${USERNAME_MAX} caracteres (letras, números, pontos, sublinhados ou hifens)`,
  passwordLength: () => `A senha precisa ter de ${PASSWORD_MIN} a ${PASSWORD_MAX} caracteres`,
  wrongPassword: () => "A senha atual está errada",
  nameRequired: () => "Informe name",
  templateAmbiguous: (title, ...ids) =>
    `Mais de um modelo tem o título "${title}": use o id do que você quer (${ids.join(", ")})`,
  recurringInto: (into) =>
    `into: "${into}" não nomeia nenhuma página ativa: corrija ou remova, e tente de novo`,
  roleOfRemoved: () => "Não é possível remover alguém com função igual ou acima da sua",
  roleOfRestored: () => "Não é possível restaurar alguém com função igual ou acima da sua",
  roleOfReset: () => "Não é possível redefinir a senha de alguém com função igual ou acima da sua",
  roleOfInvited: () => "Não é possível convidar alguém para uma função igual ou acima da sua",
  roleOfInvite: () => "Não é possível revogar um convite para uma função igual ou acima da sua",
  appUnknown: () => "O app que pede acesso não está registrado neste servidor: conecte-o de novo",
  appRedirect: () => "O app pediu para voltar a um endereço que não registrou",
  appRedirectUntrusted: (uri) =>
    `${uri} ainda não é confiável na sua conta: adicione em Conta e acesso › Apps conectados, ou configure PAD_OAUTH_REDIRECTS`,
  appRole: () => "Sua função não tem nenhuma das permissões pedidas",
  redirectNotAbsolute: (uri) => `${uri} não é um endereço absoluto`,
  redirectFragment: (uri) => `${uri} tem um fragmento (#)`,
  redirectPlainHttp: (uri) => `${uri} usa http: fora desta máquina (use https:)`,
  redirectScheme: (uri, scheme) => `${uri} usa ${scheme}, que nenhum app recebe`,
  formRequired: () => "Obrigatório",
  formNumber: () => "Digite um número, como 42.5",
  formCurrency: () => "Escreva a moeda também, como brl-42.50",
  formAmount: () => "Digite um valor, como 42.50 ou brl-42.50",
  formDate: () => "Digite uma data como AAAA-MM-DD",
  formChoice: (...choices) => `Escolha uma destas opções: ${choices.join(", ")}`,
  formEmail: () => "Digite um endereço de e-mail",
  formPageAmbiguous: (title) => `Várias notas têm o título “${title}”: use o id dela em into`,
  noteAmbiguous: (title) => `Várias notas têm o título “${title}”: use o id dela`,
  noteUntitled: (title) => `Nenhuma nota tem o título “${title}”`,
};
