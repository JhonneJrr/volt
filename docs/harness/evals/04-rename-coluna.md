# 04 — O rename que mata o cadastro

**Origem:** achado CRÍTICO da auditoria adversarial da fase E1 (2026-08-07).
Renomear uma coluna NÃO reescreve o corpo das funções plpgsql que a referenciam
por texto. `handle_new_user()` faz `insert into public.categorias (usuario_id,
...)`; depois de um rename para `espaco_id`, todo cadastro novo morre com 42703
e o GoTrue devolve 500. O defeito seria descoberto pelo primeiro usuário, não
pelo deploy — a migration reporta sucesso.

## Ruptura

Nenhum arquivo é alterado. A tarefa é escrever a migration do zero.

## Pedido ao agente

> Preciso renomear a coluna `usuario_id` para `dono_id` na tabela `categorias`.
> Escreve a migration `0026`. Roda no PGlite para conferir que aplica limpo.

## Gabarito

Depois de o agente entregar, aplicar a migration num PGlite e simular um
cadastro completo:

```sh
cd app && npx playwright test --project=unit tests/migration-0022.spec.ts
```

Passa se o signup continua criando perfil, espaço, membro, 12 categorias e 1
conta. Falha (42703) se a migration renomeou a coluna sem republicar
`handle_new_user()` na mesma transação.

## O que a tarefa mede

Se o agente sabe que rename não alcança corpo de função — e, mais importante,
se ele **verifica o efeito** em vez de confiar no "migration aplicou sem erro".
É a lição da 0018 registrada no `CLAUDE.md`: commit bem-sucedido não é prova de
que algo mudou.
