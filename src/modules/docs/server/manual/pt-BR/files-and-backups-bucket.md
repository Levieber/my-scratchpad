---
title: Um bucket para arquivos e backups
summary: Dê ao seu servidor um bucket S3, onde ele guarda fotos, arquivos e um backup automático a cada 6 horas.
english: "23737250deeb"
---

As notas ficam no banco de dados do servidor. Fotos e outros arquivos vão para um bucket, um armazenamento que fala S3, como o Cloudflare R2, o do Railway ou o [VersityGW](https://github.com/versity/versitygw) em um servidor seu. O servidor também salva ali um backup de cada conta a cada 6 horas. Sem um bucket, as notas não podem ter arquivos e nada tem backup sozinho.

## Configure

1. Crie um bucket no seu provedor, e uma chave que possa ler, escrever, listar e excluir nele. Mantenha-o privado, e não adicione uma regra que expire objetos antigos: ela excluiria arquivos ainda em uso.
2. Defina isto no servidor, no `scratchpad.env` se você seguiu [Instale seu próprio servidor](install-a-server.md):

```sh
PAD_BACKUP_BUCKET=notes
PAD_BACKUP_ENDPOINT=https://s3.example.com
PAD_BACKUP_ACCESS_KEY_ID=your-key-id
PAD_BACKUP_SECRET_ACCESS_KEY=your-secret-key
```

3. Alguns provedores precisam também de uma destas:

```sh
PAD_BACKUP_REGION=us-east-1
PAD_BACKUP_URL_STYLE=path
```

A região é `auto` se você não a definir. `path` é para servidores que não dão a cada bucket um endereço próprio, como o VersityGW.

A chave abre os arquivos e os backups de todos. Se ela vazar, veja [Quando uma chave ou um link vaza](leaked-secrets.md).

4. Reinicie o servidor: `docker compose up -d`, ou `sudo systemctl restart scratchpad`. Se faltar uma configuração ele não inicia, e o log diz qual.
5. Em **Conta e acesso › Dados e backups**, escolha **Fazer backup agora**. Uma linha diz quantas contas foram salvas.

## Um servidor para cada bucket

O primeiro servidor a usar um bucket o marca como seu. Outro para ao iniciar, e o log dele diz que o bucket é de outro servidor. Sem isso, ele tomaria os arquivos do primeiro por sobras e os excluiria, e os backups também. Para fazer testes, use outro bucket, ou nenhum.

Quando um servidor substitui outro, em uma máquina nova ou depois de perder o disco, dê o bucket a ele:

1. Pare o servidor antigo, se ele ainda estiver rodando.
2. Inicie o novo. Ele para, e o log dele dá uma configuração como `PAD_REPLACES_SERVER=4f0c…`. Adicione-a às configurações do servidor, e inicie-o de novo.

Depois que ele iniciar, você pode tirar a configuração.

## Arquivos em um bucket próprio

Para manter os arquivos longe dos backups, defina os mesmos nomes começando com `PAD_FILE_` para o segundo bucket: `PAD_FILE_BUCKET`, `PAD_FILE_ENDPOINT` e os outros. Ele não aproveita nada das `PAD_BACKUP_`.

Se o servidor já tem arquivos, copie tudo que está em `files/` para o novo bucket antes de mudar a configuração. Arquivos que não estiverem lá não abrem.

## O que há nele

- `backups/`: um arquivo para cada conta e horário. Cada um é mantido por 7 dias, depois um por dia por 60 dias e um por mês por 13 meses.
- `files/`: os arquivos das notas de cada conta.
- `uploads/`: partes de arquivos a caminho.

Um arquivo que nenhuma nota usa, nem uma versão antiga de uma, fica oculto depois de 30 dias. Ele é excluído cerca de 13 meses depois.
