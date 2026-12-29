---
title: Fazer backup e restaurar
summary: Guarde uma cópia das suas notas, traga de volta o que se perdeu e reconstrua um servidor com as notas de todos.
english: "bc89325ab5e0"
---

Há três tipos de cópia:

- **Uma exportação:** as notas de uma conta em um arquivo que você guarda. Qualquer pessoa pode fazer.
- **Os backups do servidor:** todas as contas, a cada 6 horas, quando o servidor tem [um bucket](files-and-backups-bucket.md).
- **Uma cópia do banco de dados:** o servidor inteiro, com contas e senhas. Quem cuida dele pode fazer.

## Exporte suas notas

Em **Conta e acesso › Dados e backups**, escolha **Exportar tudo**. Ou em um terminal:

```sh
pad export notes.tar
```

Ela tem suas notas, o histórico, as visualizações e as fixações, e um `.tar` tem também os arquivos. Funciona em qualquer servidor do Scratchpad, então também é assim que você se muda para outro.

## Traga notas de volta de um backup

Faça isto quando as notas também não estão mais na lixeira.

1. Em **Conta e acesso › Dados e backups**, baixe o backup de antes de elas se perderem. **Ir para um dia** encontra os de uma data.
2. Escolha **Importar…** no mesmo lugar, e selecione esse arquivo.

Só volta o que falta. Uma nota que ainda existe fica como está, então nada do que você escreveu depois se perde. Uma nota que está na lixeira também não é alterada: restaure-a por lá.

## Copie o banco de dados inteiro

Sem um bucket, este é o seu backup. Pare o servidor antes, para a cópia sair completa. Com o `compose.yaml` de [Instale seu próprio servidor](install-a-server.md):

```sh
docker compose stop scratchpad
docker compose cp scratchpad:/data ./scratchpad-copy
rm -f scratchpad-copy/server-id.pad.db
docker compose start scratchpad
```

O arquivo que fica de fora diz qual servidor é este, para que uma cópia iniciada em outro lugar não possa alterar [o bucket do verdadeiro](files-and-backups-bucket.md).

Sem Docker, pare o servidor e copie `pad.db`, em `.local/share/scratchpad`. Mantenha a cópia privada, e em outra máquina.

Para voltar a ela, coloque-a no lugar do atual. **Tudo que foi escrito depois da cópia se perde.**

```sh
docker compose stop scratchpad
docker compose cp ./scratchpad-copy/. scratchpad:/data
docker compose start scratchpad
```

Os arquivos estão no bucket, não nesta cópia.

## Reconstrua um servidor a partir do bucket

Quando o banco de dados se perde e você não tem uma cópia dele, os backups no bucket têm as notas de todos. Eles não têm contas, senhas, apps conectados, tokens de acesso nem links compartilhados, então isso é feito de novo.

Cada backup se chama `pad-<conta>-<data>.json.gz`, pelo id da conta e não pelo nome de usuário. Anote agora qual é de quem: cada pessoa vê o id no nome de um backup que ela baixa.

Você precisa da [linha de comando da AWS](https://aws.amazon.com/cli/), que funciona com qualquer bucket S3, e das configurações que o seu servidor tem para ele.

1. Baixe os backups. O `read` espera você colar a chave secreta e apertar Enter, sem mostrá-la:

```sh
export AWS_ACCESS_KEY_ID=your-key-id AWS_DEFAULT_REGION=us-east-1
export AWS_ENDPOINT_URL=https://s3.example.com
read -rs AWS_SECRET_ACCESS_KEY && export AWS_SECRET_ACCESS_KEY
mkdir -m 700 restore
aws s3 cp --recursive s3://notes/backups/ restore
```

2. Inicie um servidor vazio com as mesmas configurações e o mesmo bucket. Ele para, porque o bucket ainda é do servidor perdido: adicione a configuração `PAD_REPLACES_SERVER` que o log dele dá, e inicie-o de novo. Abra-o com o token de configuração e crie a primeira conta, que recebe de novo o id da primeira: `owner`.
3. Em **Conta e acesso › Convites**, convide cada uma das outras pessoas, e espere até que tenham entrado. Deixe de fora quem já tinha saído.
4. Dê a cada pessoa convidada os arquivos dela. A conta tem um id novo, que está no nome do backup que **Fazer backup agora** cria para ela:

```sh
aws s3 cp --recursive s3://notes/files/OLD-ID/ s3://notes/files/NEW-ID/
```

5. Dê a cada pessoa o backup mais recente dela de antes da perda, e o de mais ninguém. Ela escolhe **Importar…** em **Conta e acesso › Dados e backups** e o seleciona. A primeira conta faz o mesmo com `pad-owner-…`.
6. Confira que as notas e os arquivos abrem, e então exclua a pasta `restore`. Cada pessoa conecta de novo seus apps e agentes, e compartilha de novo o que estava compartilhado.

Os arquivos esperam 30 dias no bucket até suas notas voltarem, e mais tempo enquanto um backup os lista.

## Pratique antes de precisar

Importe um backup em um servidor no seu computador, o que não muda nada no verdadeiro. Não dê a ele as configurações do bucket: um servidor para praticar não precisa de nenhum.

Em um terminal, confira antes para onde o `pad` aponta, com `pad status`. No terminal de um agente de programação é o servidor do agente, e o `pad` se recusa a rodar quando `PAD_URL` informa outro.
