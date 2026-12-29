---
title: Entrada e senhas esquecidas
summary: Como as pessoas entram no seu servidor, o que fazer com uma senha esquecida e como trazer de volta uma conta removida.
english: "74f51c7911d3"
---

Cada pessoa tem um nome de usuário, uma senha e notas só dela. Um navegador continua conectado até ficar 30 dias sem uso.

- **Conta e acesso › Dispositivos** lista onde você está conectado e desde quando, e desconecta qualquer um deles.
- **Conta e acesso › Conta** muda a sua senha. Seus outros navegadores são desconectados. Os apps conectados e os tokens de acesso continuam funcionando.

## Alguém esqueceu a senha

1. Em **Conta e acesso › Membros**, alguém com uma função mais alta escolhe **Redefinir senha** para essa pessoa.
2. Envie o link a ela. Ele funciona uma vez, por uma hora.
3. Ela o abre, define uma senha nova e já entra.

**Quem abrir o link pode entrar como essa pessoa**, então envie só a ela. O servidor não envia e-mails. Membros lista os links ainda não usados, e revoga um que foi enviado por engano.

## A conta mais alta esqueceu a senha

Ninguém está acima dela, então o link vem do próprio servidor. Rode a linha do jeito que você o instalou. O servidor pode continuar ligado:

```sh
# with compose.yaml, in its folder
docker compose exec scratchpad /app/pad-server reset-password
# with Docker alone
docker exec scratchpad /app/pad-server reset-password
# on Railway, with its command line
railway ssh -- /app/pad-services reset-password
```

Sem Docker, rode isto na pasta do código, com o usuário que roda o servidor e com o `PAD_DB` e o `PAD_PUBLIC_URL` dele:

```sh
bun src/server.ts reset-password
```

Ele mostra um link, e nada muda até o link ser usado. Se várias contas têm a função mais alta, coloque o nome de usuário no fim.

## Traga de volta uma conta removida

Uma conta que foi removida, ou que saiu, é mantida por 30 dias, a menos que quem a removeu tenha escolhido excluí-la na hora. **Conta e acesso › Membros** a lista com o dia em que será apagada, e **Restaurar** a traz de volta com as notas, o histórico, as visualizações, as fixações e a senha.

Os apps conectados, os tokens de acesso, os links compartilhados e os backups anteriores dela não voltam. Só alguém com uma função mais alta pode restaurá-la.
