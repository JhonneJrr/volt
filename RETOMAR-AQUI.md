# RETOMAR AQUI

**A rodada de polimento visual pós nav-retrátil do Volt Empresa está FECHADA,
mas AINDA NÃO MESCLADA (27/08).** As 9 tarefas de produto do plano
`docs/superpowers/plans/2026-08-27-polimento-visual-empresa.md` fecharam sem
Critical sobrevivendo ao fix loop: a Tarefa 7 (única com revisão escalada a
Opus, por ser lógica de foco/interação nova) teve 1 rodada de fix que também
absorveu — por decisão explícita do dono de poupar token — uma regressão real
da Tarefa 6, já fechada como "complete"; a Tarefa 8 teve 1 rodada de fix (1
Important, docblock invertido) e um retarget de "Setor" para "Categoria"
decidido em ruling do controlador. Um fix fora do plano (Causa 1 — navegação
de mês em Lançamentos) entrou entre as Tarefas 7 e 8, verificado por teste
dedicado + suíte `visual-empresa` inteira, sem revisão de tarefa própria (por
pedido do dono). Esta Tarefa 10 rodou o portão completo do branch inteiro e
registrou as dívidas — não houve revisão final whole-branch dedicada nesta
rodada (corte de token autorizado pelo dono a partir da Tarefa 8).

**Leia `docs/ROADMAP-EMPRESA.md` PARTE 6** (seção "Da rodada de polimento
visual — pós nav-retrátil") — tem as sete dívidas que esta rodada abre: um
`<h1>` duplicado em `/empresa/consultor` (parked, página fora do escopo), a
duplicação de markup do seletor de ícone/cor entre `CategoriasDoSetor.tsx` e
`AddCategoriaDialog.tsx` (parked, fora do escopo de arquivos da Tarefa 8), o
retarget de Setor→Categoria pendente de validação com o dono, dois achados
menores de metodologia de teste (Tarefas 4 e 5), uma frase mal escrita no
documento de direção visual, e a dívida explícita da Causa 2 (Consultor grava
tudo como pago). O relatório completo desta Tarefa 10 — comandos exatos,
números do portão e autorrevisão — está em
`.superpowers/sdd/2026-08-27-polimento-visual-empresa/task-10-report.md`. O
ledger completo de todas as 10 tarefas, com cada ruling do controlador, está
em `.superpowers/sdd/2026-08-27-polimento-visual-empresa/progress.md`.

---

## O portão de fecho — números reais medidos em 27/08 (Tarefa 10)

Rodado em série, sem paralelismo: `lint && build && unit &&
visual-empresa && visual --workers=1`.

| projeto | resultado |
|---|---|
| `lint` | 0 erro, 46 warnings pré-existentes, **zero `jsx-a11y`** |
| `build` | limpo |
| `unit` | **711 passed** |
| `visual-empresa` | **196 passed** |
| `visual` (`--workers=1`, isolado) | **217 passed · 2 skipped · 0 failed** |

Bate os pisos herdados da rodada de navegação retrátil (`unit` ≥706,
`visual-empresa` ≥178, `visual` 217/2/0). Nenhum flake em nenhum dos três
projetos.

---

## O que ficou aberto

Ver PARTE 6 do `ROADMAP-EMPRESA.md` (seção desta rodada, itens 31–37) para o
texto completo de cada dívida. Resumo: dois achados "Important" deixados
deliberadamente parked por estarem fora do escopo de arquivos do plano (o
`<h1>` duplicado do Consultor, e a duplicação do seletor de ícone/cor), uma
decisão de produto pendente de validação com o dono (o retarget de Setor para
Categoria na Tarefa 8), dois achados menores de metodologia de teste, uma
imprecisão cosmética no documento de direção visual, e a dívida explícita da
Causa 2 (fora do plano, o Consultor grava lançamento como já pago
independente de data).

---

## 🎯 O que fazer ao retomar

**Parar e apresentar ao dono — mesmo protocolo da rodada anterior.** Não há
autorização de merge/push ainda: apresentar os números do portão acima e as
dívidas da PARTE 6, e esperar a palavra dele antes de mesclar em `master` (ou
de aplicar qualquer coisa em produção — esta rodada não tem nenhuma migration
pendente). Depois da decisão dele sobre o merge, ler PARTE 3 item 5 do
`ROADMAP-EMPRESA.md` (a fila de candidatos à próxima fase) para o próximo
passo de produto.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar os templates
dela, verbatim. As regras de higiene do harness estão na PARTE 1 e PARTE 5 do
`ROADMAP-EMPRESA.md` — não duplicadas aqui.

Este arquivo é só o ponteiro — não duplique conteúdo aqui.
