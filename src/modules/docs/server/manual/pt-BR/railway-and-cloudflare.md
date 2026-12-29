---
title: Railway e Cloudflare
summary: Coloque o seu servidor no Railway com a Cloudflare na frente, a partir dos arquivos do repositório.
english: "8ccbfd020443"
---

O repositório descreve tudo: o servidor, o disco e o bucket dele no Railway, e o endereço e a proteção na Cloudflare. Um comando cria tudo, e o mesmo comando muda depois. As duas empresas podem cobrar, então veja os preços antes.

Você precisa do [Bun](https://bun.sh), do [Node.js](https://nodejs.org), do Git, de uma conta no [Railway](https://railway.com) e uma na [Cloudflare](https://www.cloudflare.com), e de um domínio que a Cloudflare gerencie.

## Configure

1. Faça um fork do [repositório](https://github.com/Levieber/my-scratchpad) no GitHub, e deixe o Railway ler o seu fork.
2. Baixe o código do seu fork:

```sh
git clone https://github.com/your-name/my-scratchpad && cd my-scratchpad
bun install --cwd .infra
```

3. Crie um token de cada lado:
   - **Railway:** um token para o seu workspace.
   - **Cloudflare:** um token só para o seu domínio, com Zone: Read, Zone Settings: Edit, DNS: Edit, Firewall Services: Edit, Zone WAF: Edit e Cache Rules: Edit.
4. Diga o que é seu. Copie `.infra/.env.example` para `.infra/.env` (o Git ignora o arquivo, e `bun --cwd .infra run` o carrega sozinho), ou preencha os valores só neste terminal. Cada `read` espera você colar um token e apertar Enter, sem mostrá-lo nem guardá-lo no histórico do terminal. O id da conta está na página do seu domínio na Cloudflare:

```sh
read -rs RAILWAY_API_TOKEN && export RAILWAY_API_TOKEN
read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
export CLOUDFLARE_ACCOUNT_ID=your-account-id
export SCRATCHPAD_DOMAIN=notes.example.com
export SCRATCHPAD_CF_ZONE=example.com
export SCRATCHPAD_RAILWAY_REPO=your-name/my-scratchpad
```

5. Veja o que ele faria, e leia. Regras que você já tem nesse domínio da Cloudflare podem ser substituídas:

```sh
bun --cwd .infra run plan
```

6. Faça:

```sh
bun --cwd .infra run deploy
```

7. No Railway, abra o log do serviço `web` e encontre o token de configuração. Abra o seu endereço, digite o token e escolha um nome de usuário e uma senha.

Guarde a pasta `.infra/.alchemy`: ela lembra o que foi criado, e não está no Git.

## Depois

- Arquivos e backups já funcionam: o bucket faz parte.
- Cada push para o `main` do seu fork coloca uma versão nova no ar. Veja [Atualize seu servidor](update-a-server.md).
- O disco e o bucket são protegidos: o comando se recusa a excluí-los ou substituí-los.
- [Todas as configurações](settings.md) tem mais opções, como a região ou um disco que você já tem.
