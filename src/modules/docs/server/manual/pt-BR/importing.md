---
title: Trazendo seus dados
summary: Transforme dados de qualquer aplicativo, arquivo ou serviço em notas, e traga mais depois sem repetir nenhum.
english: "d8468a969511"
---

Para levar notas de um servidor deste aplicativo a outro, use <<ui:settings.exportAll>> em um e <<ui:settings.import>> no outro, em <<ui:accountNav.backups>>. Quando suas notas têm arquivos, a exportação é um `.tar` que também os contém. Um backup que você baixou de lá também volta com <<ui:settings.import>>.

Dados de qualquer outro lugar, como uma planilha ou seu banco, primeiro viram um arquivo de notas. A parte avançada diz como escrever um, e um agente pode fazer isso por você. Depois escolha <<ui:settings.import>> e o arquivo.

<!-- advanced -->

1. **Transforme cada registro em uma nota.** O que dá nome a ele é o `title`, um texto mais longo é o `body`, e cada valor que você queira buscar ou somar é uma tag `nome:valor`.
2. **Dê a cada uma um id estável**, feito a partir do id do próprio registro: `bank-2026-12-05-0042`. São 8 a 64 letras, dígitos, `-` ou `_`. Uma nota cujo id já existe é pulada, então importar o mesmo arquivo duas vezes, ou um mais novo que repete parte dele, adiciona só o que falta.
3. **Escreva-as como uma lista JSON.** `parent_id` põe uma nota sob uma página, pelo id da página. `created_at` mantém a data original:

```json
[
  {
    "id": "bank-2026-12-05-0042",
    "title": "Market",
    "body": "",
    "tags": ["entry", "date:2026-12-05", "amount:brl-42.50", "account:checking"],
    "created_at": "2026-12-05T12:00:00.000Z"
  }
]
```

4. **Experimente com poucas.** Importe um arquivo com três registros e olhe como ficaram, depois importe o resto.
5. **Importe** com `pad import notes.json`, ou `POST /api/import`. A resposta diz quantas foram adicionadas, quantas já existiam, e o que foi recusado e por quê.

Um agente cujo acesso não permite importar cria as notas uma a uma, com os mesmos ids: um `id` repetido é recusado, então tentar de novo é seguro.

Pulada quer dizer deixada como está: importar um registro de novo não atualiza a nota dele.
