# RETOMAR AQUI

**A fase Empresa 5 — autoridade de pessoas, aging, Contas, recorte por setor,
Análises — está FECHADA, portão completo (Task 17) rodado em série no final.**
As 17 tasks do plano
`docs/superpowers/plans/2026-08-25-empresa5-completude-e-recorte.md` fecharam
sem nenhum Critical em revisão; duas rodadas de fix pequenas (Task 7, Task 16)
endereçaram 1 Important real cada, ambas fora do mandato do plano. O workspace
da fase (`.superpowers/sdd/2026-08-25-empresa5-completude-e-recorte/`) **não
foi apagado neste fecho** — fica até o dono decidir sobre o merge.

**Ainda NÃO mesclada em `master`, por instrução explícita do próprio plano
(Task 17): o merge é decisão do dono.** `master` é auto-deploy pela Vercel —
todo push publica. Não houve push nem merge nesta task.

**Leia `docs/ROADMAP-EMPRESA.md` PARTE 2** (seção "Fase Empresa 5") — tem o
estado novo completo: entrega por task, os dois gates do dono e como cada um
foi fechado, e as contagens reais do portão. A **PARTE 3** tem a ordem de
trabalho (Fase 5 fechada, fila de candidatos a Fase 6). A **PARTE 6** tem as
dívidas — sete fechadas nesta fase, com a task/commit que fechou cada uma.

**E leia `docs/MAPA-DE-PROCESSOS.md`** — a fonte de domínio das abas, agora com
**9 abas** (a tabela ganhou Contas e Análises nesta fase).

---

## Migrations desta fase — as duas aplicadas em produção

Ambas autorizadas **explicitamente pelo dono na conversa** (não autorização
genérica de ausência — infraestrutura irreversível de produção nunca é
coberta por ela), ambas aplicadas em 25/08 e confirmadas por releitura do
catálogo:

1. **`0039_autoridade_de_pessoas.sql`** (Task 4) — 27/27 instruções. Cria
   `rank_escopo`/`pode_outorgar_cargo` e leva
   `definir_cargo_do_membro`/`definir_ativo_do_membro`/
   `remover_membro_do_espaco` a aceitar dono **ou** `gerir_pessoas` dentro do
   limite de outorga. Rollback em `supabase/migrations/rollback/0039_down.sql`
   — não destrói dado.
2. **`0040_recorte_por_setor.sql`** (Task 13) — 25/25 instruções. `aportes`
   herda a visibilidade de `metas`; `categorias` ganha `setor_id` (FK
   composta) com 4 policies novas. Rollback em
   `supabase/migrations/rollback/0040_down.sql` — **este DESTRÓI dado** (apaga
   a atribuição de setor de toda categoria).

Detalhes completos (instruções, funções, policies, medição antes/depois) na
PARTE 2 do `ROADMAP-EMPRESA.md`.

---

## O portão de fecho — números reais medidos em 25/08 (Task 17)

Rodado em série, sem paralelismo: `lint && build && unit && visual-empresa &&
visual --workers=1`.

| projeto | resultado |
|---|---|
| `lint` | 0 erro (44 warnings pré-existentes, zero `jsx-a11y`) |
| `build` | limpo |
| `unit` | **655 passed** |
| `visual-empresa` | **155 passed** |
| `visual` (`--workers=1`, isolado) | **210 passed · 2 skipped · 0 failed** |

Bate todos os pisos do plano (`unit` ≥626, `visual-empresa` ≥149, `visual`
210/2/0). Nenhum flake nesta corrida.

---

## O que ficou aberto

- **Dívida 16 — polimento cosmético da Hierarquia**, pedido pelo dono em
  22/08, ainda sem veículo (a vistoria D13 que o cobraria foi arquivada). Esta
  fase mexeu na *autoridade* da tela (dívidas 14/15) mas não no visual. Cobrar
  na próxima vez que ele usar a tela a fundo.
- **Dívida 19 — parcialmente aberta.** Os três caminhos de criação do lado
  Pessoal (`CompartilharPage.tsx:178`, `useCarteiraData.ts:91`,
  `useConsultor.ts:295`) continuam fixando `efetivada: true`; fora do recorte
  desta fase.
- O resto do que ficou pendente do dono (rotacionar PAT/senha do Postgres,
  `supabase/schema.sql` desatualizado, conta órfã, senha provisória) está na
  **PARTE 7 do `ROADMAP-EMPRESA.md`**, sem mudança nesta fase.

**Dívidas fechadas nesta fase** (14, 15, 17, 18, 22, 24, 26) — detalhe de cada
uma, com task e commit, na seção "Resolvidas" da **PARTE 6**.

---

## 🎯 O que fazer ao retomar

1. **Decisão do dono: merge em `master`?** Esta task parou aqui de propósito.
   Apresentar a ele os números do portão, as dívidas fechadas e o que ficou
   aberto (acima), e esperar a palavra.
2. Se ele autorizar o merge: seguir `superpowers:finishing-a-development-branch`.
3. Depois do merge (ou se ele decidir não mesclar agora): ler PARTE 3 item 5
   do `ROADMAP-EMPRESA.md` — a fila de candidatos a Fase 6.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar os templates
dela, verbatim. As regras de higiene do harness (portas do Playwright,
`sed -i` em arquivo CRLF, nunca `git checkout --` sobre prova por mutação,
nunca dois implementadores em paralelo, commitar em etapas) estão na PARTE 1
e PARTE 5 do `ROADMAP-EMPRESA.md` — não duplicadas aqui.

Este arquivo é só o ponteiro — não duplique conteúdo aqui.
