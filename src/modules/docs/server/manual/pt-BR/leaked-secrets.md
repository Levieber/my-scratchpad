---
title: Quando uma chave ou um link vaza
summary: O que cada token, link e chave abre, como encerrar ou trocar cada um, e o que conferir depois.
english: "656b9927e751"
---

Encerre ou troque primeiro, e procure o que aconteceu depois. Excluir a mensagem, o commit ou o arquivo onde estava não basta: alguém pode ter copiado.

## Algo de uma conta

Cada pessoa faz isto na própria conta:

- **Um token de acesso** faz o que as permissões dele deixam. **Conta e acesso › Tokens de acesso** mostra quando cada um foi usado pela última vez. Revogue-o, e crie outro para a ferramenta que precisa dele.
- **Um app ou agente conectado,** ou o computador onde ele roda: desconecte-o em **Conta e acesso › Apps conectados**, e conecte-o de novo.
- **Um link compartilhado** mostra a nota a quem o tiver. Em **Compartilhadas**, renove-o para ter um link novo, ou revogue-o.
- **Uma senha:** mude-a em **Conta e acesso › Conta**. Seus outros navegadores são desconectados. **Os tokens de acesso e os apps conectados continuam funcionando**, então olhe também as duas listas: quem entrou pode ter adicionado um.
- **Um celular ou computador perdido:** desconecte-o em **Conta e acesso › Dispositivos**, e desconecte os apps que rodavam nele.

Um convite ou um link de redefinição de senha que foi para a pessoa errada é revogado em **Conta e acesso › Convites** ou **Membros**. Se já foi usado, veja quem entrou, ou redefina aquela senha de novo.

Depois, procure na atividade e na lixeira mudanças que você não fez.

## As chaves do bucket

Elas abrem todos os arquivos e todos os backups, de todas as contas, e podem excluí-los. Os backups têm as notas e o histórico delas. As chaves ficam em `PAD_BACKUP_ACCESS_KEY_ID` e `PAD_BACKUP_SECRET_ACCESS_KEY`, e nos mesmos nomes começando com `PAD_FILE_` quando os arquivos têm um bucket próprio.

1. No seu provedor, crie uma chave nova para o mesmo bucket. No Railway, a aba **Credentials** do bucket cria novas no lugar das antigas.
2. Coloque-a nas configurações do servidor, e reinicie o servidor. No Railway, confira se as variáveis do serviço `web` têm os valores novos, e publique-o de novo.
3. Em **Conta e acesso › Dados e backups**, escolha **Fazer backup agora**, e abra uma nota com uma foto. Os dois funcionam quando a chave nova funciona.
4. Exclua a chave antiga no seu provedor. Até lá, ela ainda abre o bucket.
5. Confira se os backups de antes ainda aparecem na lista. Se o seu provedor guarda um registro de acesso, procure o que você não reconhece.

O que estava no bucket pode ter sido lido, e uma chave nova não muda isso. Avise as pessoas que usam o seu servidor, para que cada uma troque o que tinha escrito em uma nota, como uma senha.

## As configurações do servidor

Quando a empresa que hospeda o seu servidor diz que as variáveis dos clientes vazaram, trate como vazado cada segredo que está nelas:

- **As chaves do bucket:** como acima.
- **`PAD_SETUP_TOKEN`** cria a primeira conta, e não abre nada depois que ela existe. Tire-o das configurações.
- **`RAILWAY_API_TOKEN` e `CLOUDFLARE_API_TOKEN`** ficam no computador de onde você publica, e não no servidor. O primeiro alcança o servidor, as variáveis e o disco dele, e o segundo, o seu domínio. Revogue cada um onde o criou, e crie outro. Depois que o primeiro vaza, troque também as chaves do bucket.

A pasta `.infra/.alchemy` também pode ter as chaves do bucket. Trate uma cópia dela como um vazamento delas.

## O banco de dados, ou uma cópia dele

Ele tem as notas de todos como são. Senhas, tokens de acesso, sessões e apps conectados são guardados em uma forma que não serve para entrar, mas **os links compartilhados são guardados inteiros e continuam abrindo as notas**.

1. Cada pessoa renova ou revoga os seus links em **Compartilhadas**.
2. Cada pessoa muda a sua senha. Uma curta ou comum pode ser adivinhada a partir do que é guardado.
3. Cada pessoa troca qualquer segredo que tinha escrito em uma nota.

## Alguém entrou no servidor

Essa pessoa pôde ler tudo, e mudar. Trocar as chaves naquela máquina não basta, já que ela veria as novas.

1. Pare o servidor, e guarde uma cópia do disco dele para olhar depois.
2. Troque as chaves do bucket.
3. Comece em uma máquina nova, com [uma cópia do banco de dados](backups.md) de antes do que aconteceu, e as chaves novas. Ele para na primeira vez, e o log dele dá a configuração que [entrega o bucket a ele](files-and-backups-bucket.md).
4. Cada pessoa muda a sua senha, revoga os seus tokens de acesso, desconecta os seus apps e renova os seus links compartilhados.
