# RETOMAR AQUI

**A rodada de polimento de front — navegação retrátil do Volt Empresa +
limpeza dos cabeçalhos — está FECHADA e MESCLADA em `master` (27/08).** As 7
tarefas do plano `docs/superpowers/plans/2026-08-26-nav-retratil-e-cabecalhos.md`
fecharam sem Critical em revisão que sobrevivesse ao fix loop; a Tarefa 3 teve
1 rodada de fix (6 minors), a Tarefa 5 teve 1 rodada (3 fixes + 1 ruling + 6
minors), a Tarefa 6 teve 1 rodada (5 fixes + 3 minors). A revisão final de
todo o branch encontrou 1 Critical + 2 Important (Gaveta sem `overflow`,
invariante de ordem paleta×barra sem prova real, deriva do documento de
design) — corrigidos numa única rodada de fix, com um achado residual (corrida
em `paleta.spec.ts`) parked e resolvido depois, junto com o mesmo padrão de
corrida que reprovou o CI (`empresa-shell-item-ativo.spec.ts` — flake
**pré-existente**, de antes desta rodada, commit `398a1f8`).

**Mesclada, enviada (`push`) e implantada — autorização explícita do dono
(27/08).** PR #1 aberto, CI vermelho encontrado (3 testes com corrida ao ler
`getComputedStyle`/`allTextContents` sem retentar), corrigido em
`e51c03a`, CI verde, PR fechado como merged automaticamente pelo push de
`master`. Deploy da Vercel confirmado com sucesso. `master` está em `e51c03a`.

**Leia `docs/ROADMAP-EMPRESA.md` PARTE 6** (seção "Da rodada de polimento —
navegação retrátil e limpeza de cabeçalhos") — tem as dívidas que esta rodada
abre: dois `<h1>` em `/empresa/pessoas`, os subtítulos adiados do lado
Pessoal, os itens menores das revisões das Tarefas 3/5/6, e dois critérios do
spec sem teste de browser dedicado (achado da própria Tarefa 7). O relatório
completo — os 16 critérios do spec §8 um a um, com evidência, e os diffs de
escopo/dependência — está em
`.superpowers/sdd/2026-08-26-nav-retratil-e-cabecalhos/task-7-report.md`.

---

## O portão de fecho — números reais medidos em 27/08 (Tarefa 7)

Rodado em série, sem paralelismo: `lint && build && unit &&
visual-empresa && visual --workers=1`.

| projeto | resultado |
|---|---|
| `lint` | 0 erro, 44 warnings pré-existentes, **zero `jsx-a11y`** |
| `build` | limpo |
| `unit` | **706 passed** |
| `visual-empresa` | **178 passed** |
| `visual` (`--workers=1`, isolado) | **217 passed · 2 skipped · 0 failed** |

Bate os pisos (`unit` ≥655, `visual-empresa` ≥155, `visual` 210/2/0). Nenhum
flake em nenhum dos três projetos.

---

## O que ficou aberto

Ver PARTE 6 do `ROADMAP-EMPRESA.md` (seção desta rodada) para o texto
completo de cada dívida. Resumo: um defeito estrutural pré-existente (dois
`<h1>` em Pessoas), dois subtítulos do lado Pessoal adiados por decisão
escrita, seis itens menores de acessibilidade/precisão das revisões, e dois
critérios do spec sem teste de browser dedicado.

Também ficam **duas notas para o dono ver no ar** (não são dívidas): a
terceira linha do cabeçalho pode ficar órfã sem o subtítulo (linha para
apagar, não redesenho); e se 256px ficar folgado, o recuo pré-autorizado é
224px.

---

## 🎯 O que fazer ao retomar

Rodada mesclada e implantada — não há decisão de merge pendente. Ler PARTE 3
item 5 do `ROADMAP-EMPRESA.md` (a fila de candidatos à próxima fase) e as
dívidas registradas na PARTE 6 (acima) para decidir o próximo passo.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar os templates
dela, verbatim. As regras de higiene do harness estão na PARTE 1 e PARTE 5 do
`ROADMAP-EMPRESA.md` — não duplicadas aqui.

Este arquivo é só o ponteiro — não duplique conteúdo aqui.
