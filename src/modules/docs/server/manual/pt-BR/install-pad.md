---
title: Instale e atualize o pad
summary: Tenha o aplicativo de linha de comando, que lê e escreve suas notas em um terminal e conecta agentes a elas.
english: "0c657ca7c95b"
---

O `pad` é um arquivo só, sem mais nada para instalar. Ele também pode ser [o próprio servidor](install-a-server.md).

## Instale

1. Baixe o arquivo do seu sistema na [versão mais recente](https://github.com/Levieber/my-scratchpad/releases/latest):

| Sistema               | Arquivo               |
| --------------------- | --------------------- |
| Linux (x64)           | `pad-linux-x64`       |
| Linux (arm64)         | `pad-linux-arm64`     |
| macOS (Apple silicon) | `pad-macos-arm64`     |
| Windows (x64)         | `pad-windows-x64.exe` |

2. No Linux e no macOS, coloque-o em uma pasta do seu `PATH`, com o nome do seu arquivo:

```sh
mkdir -p ~/.local/bin
chmod +x pad-linux-x64
mv pad-linux-x64 ~/.local/bin/pad
pad --version
```

No Windows, renomeie-o para `pad.exe` e coloque-o em uma pasta do seu `PATH`.

Se o terminal disser que não encontra o `pad`, adicione `~/.local/bin` ao seu `PATH` e abra um novo.

## A primeira vez que ele roda

O Windows e o macOS mostram um aviso, porque os arquivos não têm os certificados pagos deles.

- **O Windows** diz que protegeu o computador. Escolha **Mais informações** e depois **Executar assim mesmo**.
- **O macOS** diz que não pode verificar o desenvolvedor. Abra **Ajustes do Sistema › Privacidade e Segurança** e escolha **Abrir Mesmo Assim**.

Para conferir que um arquivo veio deste projeto, use a [linha de comando do GitHub](https://cli.github.com) no arquivo que você baixou:

```sh
gh attestation verify pad-linux-x64 --repo Levieber/my-scratchpad --signer-workflow Levieber/my-scratchpad/.github/workflows/release.yml
```

## Use com o seu servidor

Entre uma vez. Seu navegador abre para você aprovar:

```sh
pad login https://notes.example.com
pad add "Buy milk" --tag market
pad ls '#market'
```

`pad --help` lista todos os comandos, e `pad status` diz qual servidor ele usa. Sem uma entrada, ele usa o servidor deste computador. Em uma máquina sem navegador, entre com [um token de acesso](access-tokens.md).

`pad ls --ids` mostra só os ids, para os comandos que aceitam várias notas. Veja a lista primeiro e depois mova tudo para a lixeira:

```sh
pad ls '#old'
pad rm $(pad ls --ids '#old')
```

Uma lista longa é cortada, e o `pad` diz quantas notas existem e como ver todas.

## Atualize

```sh
pad update
```

Ele confere que a versão nova veio deste projeto antes de substituir a antiga. Se algo estiver errado ele para, e o `pad` fica como estava.

O `pad` procura uma versão nova a cada poucas horas e avisa quando há uma. Ele nunca se atualiza sozinho. Defina `PAD_NO_UPDATE_CHECK=1` para ele parar de procurar.

Se agentes de programação o usam, reinicie-os depois de uma atualização. `pad agent list` diz quais precisam ser renovados, com `pad agent add` e o nome do agente.

Para voltar, baixe o arquivo de uma [versão anterior](https://github.com/Levieber/my-scratchpad/releases) e coloque-o no lugar deste.
