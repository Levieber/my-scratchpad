---
title: Instale seu próprio servidor
summary: Rode o Scratchpad no seu computador, ou em um servidor que você acessa do celular, com suas notas em um disco seu.
english: "095cc1947457"
---

O Scratchpad é um programa e um arquivo de banco de dados. Escolha onde ele roda:

- **No seu computador:** só para você, enquanto esse computador está ligado.
- **Em um servidor com HTTPS:** do celular e de outros computadores, e para outras pessoas.
- **No [Railway e na Cloudflare](railway-and-cloudflare.md):** o mesmo, sem um servidor para cuidar.

## No seu computador

1. Baixe o `pad` para o seu sistema na [versão mais recente](https://github.com/Levieber/my-scratchpad/releases/latest) e [coloque-o no seu `PATH`](https://github.com/Levieber/my-scratchpad/blob/main/docs/releases.md#installing-pad).
2. Inicie o servidor e deixe o terminal aberto:

```sh
pad serve
```

3. Ele mostra uma linha com `First-run setup token`. Abra `http://127.0.0.1:7777`, digite esse token e escolha um nome de usuário e uma senha.

Suas notas ficam em `.local/share/scratchpad/pad.db`, na sua pasta pessoal. Ctrl+C para o servidor, e `pad serve` o inicia de novo com as mesmas notas.

## No seu computador, com Docker

Você precisa do [Docker](https://docs.docker.com/get-started/get-docker/) e do Git. Assim ele continua rodando quando o terminal fecha:

```sh
git clone https://github.com/Levieber/my-scratchpad && cd my-scratchpad
docker build -t scratchpad .
docker run -d --name scratchpad --restart unless-stopped -p 127.0.0.1:7777:7777 -v scratchpad:/data scratchpad
docker logs scratchpad
```

O último comando mostra o token de configuração para `http://127.0.0.1:7777`. Suas notas ficam no volume `scratchpad` do Docker.

## Em um servidor com HTTPS

Você precisa de um servidor com Docker e Git, e de um domínio que aponte para ele, como `notes.example.com`. As portas 80 e 443 precisam estar abertas. O [Caddy](https://caddyserver.com) responde nelas, e obtém e renova o certificado.

1. Crie uma pasta para ele, com o código dentro:

```sh
mkdir scratchpad && cd scratchpad
git clone https://github.com/Levieber/my-scratchpad
```

2. Nessa pasta, salve isto como `compose.yaml`, com o seu domínio:

```yaml
services:
  scratchpad:
    build: ./my-scratchpad
    command: /app/pad-services
    restart: unless-stopped
    env_file: scratchpad.env
    volumes:
      - notes:/data
  https:
    image: caddy:2
    command: caddy reverse-proxy --from notes.example.com --to scratchpad:7777
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - certificates:/data
volumes:
  notes:
  certificates:
```

3. Ao lado dele, salve isto como `scratchpad.env`. Os links que você compartilha começam com este endereço:

```sh
PAD_PUBLIC_URL=https://notes.example.com
```

4. Inicie os dois e leia o token de configuração:

```sh
docker compose up -d --build
docker compose logs scratchpad
```

5. Abra o seu endereço, digite o token e escolha um nome de usuário e uma senha.

Não abra a porta 7777 para a internet. As senhas passariam por ela sem proteção, e sem HTTPS o navegador não mantém você conectado.

Ele também atende o Claude e o ChatGPT, no seu endereço seguido de `/mcp`.

## Em um servidor, sem Docker

Você precisa do [Bun](https://bun.sh), do Git e de um proxy seu com HTTPS na frente, como o Caddy ou o nginx.

1. Com o usuário que vai rodá-lo, baixe o código:

```sh
git clone https://github.com/Levieber/my-scratchpad && cd my-scratchpad
bun install
```

2. Salve isto como `/etc/systemd/system/scratchpad.service`, com o seu usuário, suas pastas e seu endereço:

```ini
[Unit]
Description=Scratchpad
After=network-online.target
Wants=network-online.target

[Service]
User=ana
WorkingDirectory=/home/ana/my-scratchpad
ExecStart=/bin/sh /home/ana/my-scratchpad/scripts/start.sh services
Environment=PATH=/home/ana/.bun/bin:/usr/bin:/bin
Environment=PAD_PUBLIC_URL=https://notes.example.com
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

3. Inicie-o e leia o token de configuração:

```sh
sudo systemctl enable --now scratchpad
journalctl -u scratchpad
```

4. Aponte o seu proxy para `http://127.0.0.1:7777`.

Cada início monta o programa antes, e para isso a pasta precisa aceitar escrita. Se não der, o servidor roda mesmo assim, usando mais memória.

## Atrás da Cloudflare

Defina `PAD_TRUST_CF_PROXY=1` quando todo o tráfego vem pela Cloudflare, para que os limites de tentativas de entrada contem cada visitante em separado. Caso contrário, deixe-a de fora: qualquer um poderia se passar por outro visitante.

## Depois

- [Dê a ele um bucket](files-and-backups-bucket.md), para fotos, arquivos e backups automáticos.
- [Aprenda a fazer backup e restaurar](backups.md) antes de precisar.
- Convide pessoas em **Conta e acesso › Convites**.
- Conecte o terminal e os agentes de programação: `pad login https://notes.example.com`.
- Veja [todas as configurações](https://github.com/Levieber/my-scratchpad/blob/main/docs/deployment.md#configuration) (em inglês).
