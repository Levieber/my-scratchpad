---
title: Uma lista de leitura
summary: Acompanhe o que você quer ler, está lendo e já leu, com notas e páginas.
english: "060e48141255"
---

1. Crie uma página chamada Books. Adicione cada livro sob ela com <<ui:editor.subpage>>.
2. Dê a cada um a tag `book`. Em <<ui:properties.title>>, ponha um `status` (`want`, `reading`, `read`), as `pages` e, depois de ler, uma data `finished` e um `rating`.
3. Busque a tag e escolha o layout <<ui:views.layouts.board>>, agrupado por `status`.
4. Guarde com <<ui:notes.saveView>>.

O que você achou de um livro vai no texto da nota dele. Os mesmos passos servem para filmes, jogos ou cursos.

<!-- advanced -->

Um livro é uma nota com tags como `book`, `status:read`, `pages:320`, `rating:4.5` e `finished:2026-11-02`. Esta nota resume todos:

````markdown
```pad-row
[[items]]
type = "pad-stat"
label = "Reading"
query = "#book #status:reading"

[[items]]
type = "pad-progress"
label = "Books this year"
query = "#book #finished:this-year"
current = "Read = count()"
target = "24"
unit = "books"
```

```pad-chart
query = "#book #finished:this-year"
total = "Pages = sum(pages)"
group = "month:finished"
label = "Pages by month"
```

```pad-view
query = "#book #status:read"
layout = "table"
sort = "finished desc"
properties = ["finished", "rating", "pages"]
table_columns = []
totals = ["Average = round(avg(rating), 1)"]
```
````
