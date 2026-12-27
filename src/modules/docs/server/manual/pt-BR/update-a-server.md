---
title: Atualize seu servidor
summary: Leve seu servidor para uma versão mais nova, e volte se algo der errado.
english: "cbd1ddf37728"
---

## Antes

1. Leia o que mudou nas [versões](https://github.com/Levieber/my-scratchpad/releases), da sua até a nova. A sua está em **Configurações › Sobre**. Procure por **BREAKING CHANGES**.
2. Faça uma cópia das notas de todos: **Fazer backup agora** em **Conta e acesso › Dados e backups**, ou [uma cópia do banco de dados](backups.md) quando não há um bucket. Uma versão mais nova pode mudar como as notas são guardadas, e uma mais antiga nem sempre consegue lê-las depois disso.

## Atualize

Rode as linhas do jeito que você o instalou.

No seu computador, com `pad serve`: pare o servidor, e então

```sh
pad update
pad serve
```

Com o `compose.yaml` de [Instale seu próprio servidor](install-a-server.md), na pasta dele:

```sh
git -C my-scratchpad pull
docker compose up -d --build
```

Só com Docker, na pasta do código:

```sh
git pull
docker build -t scratchpad .
docker rm -f scratchpad
docker run -d --name scratchpad --restart unless-stopped -p 127.0.0.1:7777:7777 -v scratchpad:/data scratchpad
```

Suas notas estão no volume, que permanece.

Sem Docker, na pasta do código:

```sh
git pull
bun install
sudo systemctl restart scratchpad
```

No Railway, escolha **Sync fork** na página do seu fork no GitHub. O Railway então coloca a versão nova no ar sozinho.

O servidor atualiza o banco de dados ao iniciar.

## Volte

Instale a versão de antes do mesmo jeito: `git checkout v0.9.0` no lugar de `git pull`, ou o arquivo antigo do `pad` da versão dele. No Railway, implante de novo a versão de antes na lista de implantações. Para atualizar de novo depois, rode `git checkout main` primeiro. Se as notas não abrirem depois disso, coloque de volta a cópia que você fez: veja [Fazer backup e restaurar](backups.md).

O `pad` no seu computador e o servidor não precisam ser da mesma versão.
