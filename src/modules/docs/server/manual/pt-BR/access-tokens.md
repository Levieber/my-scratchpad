---
title: Tokens de acesso para scripts
summary: Deixe um script ou uma ferramenta que não abre um navegador usar suas notas, só com as permissões de que precisa.
english: "4a2018b70b1b"
---

Um token faz o papel da sua entrada em um script, uma automação ou uma máquina sem navegador. Para um app ou um agente que consegue abrir seu navegador, [conecte-o](connect-an-agent.md) em vez disso.

1. Em <<ui:accountNav.title>> › <<ui:accountNav.tokens>>, escolha <<ui:settings.newToken>> e dê a ele o nome do que vai usá-lo.
2. Escolha quando ele expira, e só as permissões de que ele precisa. Para ler notas, é uma.
3. Para deixá-lo ler só algumas notas, preencha <<ui:limit.label>>.
4. Escolha <<ui:settings.createToken>> e copie-o. Ele aparece uma vez.

O que ele escreve é assinado com o nome do token, a menos que você escolha <<ui:settings.tokenAuthorHuman>> em <<ui:settings.tokenAuthor>>. A lista diz quando cada um foi usado pela última vez. <<ui:settings.tokenRevoke>> encerra um na hora.

**Quem tem o token pode fazer o que ele permite.** Guarde-o onde a ferramenta guarda os segredos dela. Nunca o coloque em uma nota, em código ou em um endereço da web. Se ele vazou, revogue-o e crie outro: veja [Quando uma chave ou um link vaza](leaked-secrets.md).

<!-- advanced -->

## Com o `pad`

Em uma máquina sua sem navegador, entre com ele uma vez. O `read` espera você colar o token e apertar Enter, sem mostrá-lo:

```sh
read -rs TOKEN
echo "$TOKEN" | pad login https://notes.example.com --token-stdin
```

O `pad` desta máquina entrou com um token que tem <<ui:oauth.scopes.tokens:manage:self>>? Então ele pode criar o token da outra máquina e entregá-lo na hora, sem ninguém vê-lo. O `pad` imprime só o token para o próximo comando ler e, à parte, mostra a você o id e a validade:

```sh
pad token create --name server --scope notes:read:self |
  ssh server pad login https://notes.example.com --token-stdin
```

Em um script, informe-o em cada comando, com o token de onde o script guarda os segredos:

```sh
PAD_URL=https://notes.example.com PAD_TOKEN="$TOKEN" pad ls '#market'
```

## Por HTTP

Envie-o em um cabeçalho:

```sh
curl -H "Authorization: Bearer $PAD_TOKEN" "https://notes.example.com/api/notes?q=%23market"
```

Onde o `pad` já entrou, `pad api` envia o mesmo pedido com a entrada dele, sem você lidar com um token:

```sh
pad api /api/notes -X GET -f "q=#market"
pad api /api/notes -f "body=Buy milk" -f "tags[]=market"
```

Ele não pergunta nada antes de apagar ou mudar algo. `pad api --help` mostra o resto.

Todos os endereços e o que cada um precisa estão na [referência da API](/openapi.json), e `/llms.txt` é um índice curto dela.

- **`401`:** o token está errado, expirou ou foi revogado. Crie outro.
- **`403`:** o token está certo e não tem uma permissão, que a resposta diz qual é. Tentar de novo não resolve.
