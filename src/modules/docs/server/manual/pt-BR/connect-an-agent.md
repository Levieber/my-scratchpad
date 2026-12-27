---
title: Conecte um agente de IA
summary: Deixe o Claude, o ChatGPT, um agente de programação ou qualquer programa que fale MCP ler e escrever suas notas.
english: "4bc8b621ea41"
---

**Claude ou ChatGPT:** nas configurações dele na web, adicione um conector personalizado com o endereço do seu servidor seguido de `/mcp`, como `https://notes.example.com/mcp`. Deixe vazios o id e o segredo do cliente. Seu navegador então pergunta o que permitir.

**Um agente no seu computador** é configurado com um comando, na parte avançada.

<<ui:accountNav.apps>>, em <<ui:accountNav.title>>, lista o que está conectado. <<ui:settings.disconnect>> encerra o acesso na hora. O que os agentes escrevem aparece em <<ui:shell.agents>>.

<!-- advanced -->

## Um agente que o `pad` conhece

Instale o `pad`, entre com `pad login <seu servidor>` e rode `pad agent add` com o nome do agente: `claude-code`, `codex`, `opencode` ou `antigravity`. Isso dá ao agente um acesso só dele, o servidor MCP e as instruções. Depois, reinicie o agente.

Um agente pode ler e salvar notas. Para deixá-lo fazer mais, como apagar, adicione o escopo: `pad agent add codex --scope notes:delete:self`.

## Qualquer outro programa

A maioria aceita uma configuração como uma destas. Por HTTP, para um programa que consegue abrir seu navegador para entrar:

```json
{
  "mcpServers": {
    "scratchpad": {
      "type": "http",
      "url": "https://notes.example.com/mcp"
    }
  }
}
```

Ou rodando o `pad` no seu computador, depois de `pad login`:

```json
{
  "mcpServers": {
    "scratchpad": {
      "command": "/full/path/to/pad",
      "args": ["mcp"]
    }
  }
}
```

Esta usa o seu próprio acesso, então o programa pode fazer tudo que o seu `pad` pode. Deixe que ele pergunte antes de apagar ou compartilhar.

## Um app que lê só algumas notas

Um site ou um app que só lê pode ser limitado a uma tag, como `status:published`. Digite a tag ao permitir o app, ou ao criar um token de acesso para ele em <<ui:accountNav.title>> › <<ui:accountNav.tokens>>. Ele passa a ver as notas com essa tag e os arquivos que elas mostram. Tire a tag de uma nota e ela some para o app na hora.

Ele não lê o histórico de uma nota. O texto que ele lê é inteiro: um link nele ainda mostra o título de uma nota que o app não abre.

## Uma regra para começar

Ponha isto nas instruções de qualquer agente que você conectar:

```text
Before writing a component's block, read its rules, fields and examples
```
