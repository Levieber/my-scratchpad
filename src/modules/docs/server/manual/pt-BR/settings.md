---
title: Todas as configurações
summary: O que você pode definir no servidor, no bucket dele, no `pad` e ao implantar, com cada padrão.
english: "c3c00cad8af2"
---

As configurações são variáveis de ambiente. Nenhuma é obrigatória para rodar um servidor, exceto onde isso está dito. Uma vazia conta como não definida, e uma porta, um endereço, um tamanho ou um fuso horário errado para o programa, que diz por quê.

- **Com o `pad serve`:** defina-as no mesmo terminal, como em `PAD_PORT=8080 pad serve`.
- **Com Docker ou systemd:** coloque-as no `scratchpad.env`, ou em uma linha `Environment=`, como em [Instale seu próprio servidor](install-a-server.md). Depois reinicie o servidor.

## O servidor

- `PAD_PORT`: A porta em que o servidor escuta. Sem ela, vale `PORT`, que plataformas como o Railway definem. Padrão: `7777`.
- `PAD_HOST`: O endereço em que o servidor escuta. O padrão responde só a este computador. `0.0.0.0` responde à rede toda, e é o que usam a imagem Docker e as plataformas que definem `PORT`. Padrão: `127.0.0.1`.
- `PAD_DB`: O arquivo do banco de dados. Na imagem Docker é `/data/pad.db`. Escreva o caminho inteiro: `~` não é entendido aqui. Padrão: `~/.local/share/scratchpad/pad.db`.
- `PAD_PUBLIC_URL`: O endereço em que as pessoas abrem o servidor, sem caminho. Os links que você compartilha começam com ele, e aplicativos como o Claude entram por ele, então defina-o em todo servidor que eles acessam de fora. Sem ele, vale o endereço que o próprio Railway dá ao servidor. Sem nenhum dos dois, os links começam com o endereço a que cada pedido chegou, e os aplicativos não conseguem se conectar de fora.
- `PAD_SETUP_TOKEN`: O token que a primeira pessoa a abrir o servidor digita. Sem ele, o servidor cria um e o mostra uma vez no log. Guarde em segredo.
- `PAD_TRUST_CF_PROXY`: `1` quando todo o tráfego vem pela Cloudflare, para que os limites de tentativas de entrada contem cada visitante em separado. Caso contrário, deixe-a de fora: qualquer um poderia se passar por outro visitante. Padrão: `0`.
- `PAD_OAUTH_REDIRECTS`: Os endereços para onde um aplicativo pode mandar você de volta depois que você o aprova, exatos e separados por vírgulas. O padrão são os do Claude. Os seus os substituem, então mantenha os do Claude na lista se você o usa. Aplicativos neste computador são sempre permitidos. Padrão: `https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback`.
- `PAD_TZ`: O fuso horário do dia de uma nota recorrente quando ela não diz o seu, como `America/Sao_Paulo`. Padrão: `UTC`.
- `PAD_MAX_FILE_BYTES`: O maior arquivo que alguém pode enviar, em bytes, contando uma imagem antes de ser convertida. Padrão: `10485760` (10 MB).
- `PAD_FILE_QUOTA_BYTES`: O espaço que cada conta tem para os seus arquivos, em bytes, contando as imagens já convertidas. Padrão: `1073741824` (1 GB).
- `PAD_MAX_IMPORT_BYTES`: A maior importação, em bytes, sem contar os arquivos. Padrão: `67108864` (64 MB).

## O bucket de backups e arquivos

[Um bucket para arquivos e backups](files-and-backups-bucket.md) diz como configurar um.

- `PAD_BACKUP_BUCKET`: O nome do bucket no S3. Sem ele não há backups, e as notas não podem ter arquivos, a não ser com `PAD_FILE_BUCKET`. Com ele, o endereço e as duas chaves abaixo são obrigatórios.
- `PAD_BACKUP_ENDPOINT`: O endereço do serviço S3 do provedor.
- `PAD_BACKUP_ACCESS_KEY_ID`: O id da chave.
- `PAD_BACKUP_SECRET_ACCESS_KEY`: O segredo da chave. Guarde em segredo.
- `PAD_BACKUP_REGION`: A região do bucket, para provedores que pedem uma. Padrão: `auto`.
- `PAD_BACKUP_URL_STYLE`: `path` para um provedor que não dá a cada bucket um endereço próprio, como o VersityGW. Padrão: `virtual`.
- `PAD_REPLACES_SERVER`: O id do servidor que este substitui, para assumir o bucket dele. O log o informa quando o servidor para porque o bucket é de outro.
- `PAD_FILE_BUCKET`: Um segundo bucket, só para arquivos. Sem ele, os arquivos vão para o dos backups. Ele não aproveita nada das configurações acima, então precisa de endereço e chaves próprios.
- `PAD_FILE_ENDPOINT`: O endereço do serviço S3 do provedor dele.
- `PAD_FILE_ACCESS_KEY_ID`: O id da chave dele.
- `PAD_FILE_SECRET_ACCESS_KEY`: O segredo da chave dele. Guarde em segredo.
- `PAD_FILE_REGION`: A região dele. Padrão: `auto`.
- `PAD_FILE_URL_STYLE`: `path` ou `virtual`, como no primeiro. Padrão: `virtual`.

## O `pad`, e os agentes que o usam

Você raramente precisa destas: o `pad login` e o `pad agent add` guardam o que precisam. O `pad` nunca lê um arquivo `.env` da pasta em que roda, que pode ser de qualquer um.

- `PAD_URL`: O servidor a usar, no lugar do que o `pad login` salvou. Sem nenhum dos dois, é o deste computador.
- `PAD_TOKEN`: Um token de acesso, no lugar da entrada que o `pad login` salvou. Guarde em segredo.
- `PAD_TOKEN_FILE`: Um arquivo com uma entrada, no lugar do que o `pad login` escreve. `PAD_TOKEN` é então ignorado, e uma `PAD_URL` de outro servidor é recusada.
- `PAD_AGENT`: O agente cuja própria entrada é usada, criada pelo `pad agent add`. Ele nunca usa a sua: `PAD_TOKEN` e `PAD_TOKEN_FILE` são ignorados, e uma `PAD_URL` de outro servidor é recusada.
- `PAD_AUTHOR`: Em nome de quem as mudanças são registradas, quando a entrada não diz. Sem ela, o `pad` as registra como suas (`human`), e o `pad mcp` usa o nome que o programa do agente dá a si mesmo.
- `PAD_MODEL`: O modelo de IA que executa o `pad`, registrado com as mudanças dele. `--model` o informa para um comando.
- `PAD_NO_UPDATE_CHECK`: `1` impede o `pad` de procurar uma versão nova a cada poucas horas. Padrão: `0`.

## Ao implantar no Railway e na Cloudflare

Estas são para os comandos de [Railway e Cloudflare](railway-and-cloudflare.md), no terminal que os executa. `PAD_OAUTH_REDIRECTS` e `PAD_SETUP_TOKEN` definidas ali são repassadas ao servidor.

- `RAILWAY_API_TOKEN`: Um token do Railway para o workspace ou o projeto. Guarde em segredo.
- `CLOUDFLARE_API_TOKEN`: Um token da Cloudflare só para esse domínio. Guarde em segredo.
- `CLOUDFLARE_ACCOUNT_ID`: A conta da Cloudflare que tem o domínio.
- `SCRATCHPAD_DOMAIN`: O endereço do servidor, como `notes.example.com`. É obrigatório.
- `SCRATCHPAD_CF_ZONE`: O domínio na Cloudflare, como `example.com`, quando o endereço do servidor não é o próprio domínio.
- `SCRATCHPAD_RAILWAY_REPO`: O repositório do GitHub que o Railway monta: o seu fork. Padrão: `Levieber/my-scratchpad`.
- `SCRATCHPAD_RAILWAY_BRANCH`: O branch dele. Cada push para ele coloca uma versão nova no ar. Padrão: `main`.
- `SCRATCHPAD_RAILWAY_VOLUME_ID`: O id de um disco que já está ligado ao serviço `web` em `/data`, para que nenhum outro seja criado. A implantação só o consulta e não o liga: com um disco que não está ligado, as notas se perdem na próxima implantação.
- `SCRATCHPAD_RAILWAY_VOLUME_REGION`: A região do Railway onde um disco novo é criado. Padrão: `us-east4-eqdc4a`.
- `SCRATCHPAD_RAILWAY_BUCKET_REGION`: A região do Railway onde o bucket é criado. Padrão: `iad`.
- `SCRATCHPAD_ORIGIN_CNAME`: Para onde o endereço aponta, só para uma primeira vez que para porque o Railway ainda não disse.
