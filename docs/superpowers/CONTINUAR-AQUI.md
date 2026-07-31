---
tipo: handoff
data: 2026-07-30
projeto: meus-gastos
tags: [meus-gastos, handoff]
---

# Continuar aqui — estado em 2026-07-30 ~23h

> Handoff de sessão. Leia junto com o `ROADMAP.md` (fonte da verdade do progresso).
> Apagar este arquivo quando a identidade MARÉ estiver entregue.

## O que foi concluído nesta sessão

**FLUXO (redesenho de interface) — ENTREGUE E EM PRODUÇÃO.** As 11 tarefas do plano
[[2026-07-30-fluxo-redesign]], mais a onda de fast-follows da revisão final, mais 2 bugs
reportados pelo dono em aparelho real. Registrado no `ROADMAP.md` item 14.
Último commit publicado: `5944789`.

**Auditoria do plano (pedido do dono).** O plano do FLUXO tinha sido escrito por um modelo
fraco; uma auditoria em modelo forte achou **7 críticos + ~14 importantes** antes de serem
transcritos. Os briefs das Tarefas 5–11 foram reescritos com as correções. Sem isso, o gesto
de arrastar do leque teria ido a produção morto (faltava `touch-action`).

**Política de modelos — hook instalado.** `~/.claude/hooks/politica-modelos.json`, ligado no
`SessionStart` de `~/.claude/settings.json`: brainstorm/spec/plano exige Opus+; no Sonnet,
delegar planejamento a subagente Opus ou avisar o dono; **Fable nunca sem confirmação
explícita**. Memória: [[politica-de-modelos]].

**2 bugs de interação corrigidos** (causa-raiz medida em navegador, não por tentativa):
- **Tremor do Reservatório** (`d0d8ff6`): ciclo-limite entre a altura do card e o
  `overflow-anchor` do Chrome (ganho 1,055, oscilação perpétua). Fix: wrapper de altura
  **constante** no fluxo (`ALTURA_RESERVADA`), cartão compacta visualmente por dentro.
  ⚠️ **Invariante dura:** nenhum elemento novo pode ter altura-no-fluxo dependente do
  progresso de scroll, ou o loop volta.
- **Clique fantasma do FAB** (`0ee0087` + `5944789`): o `click` de compatibilidade sobrevive
  ao `preventDefault` e é hit-testado quando o diálogo já montou sob o dedo. Fix: escudo de
  click em captura no `document`, em escopo de **módulo** para sobreviver ao desmonte do
  cross-tab. Preservar junto com o `touch-none` do FAB.
- **Novo:** cobertura de **toque real** na suíte (`test.use({ hasTouch: true })` local +
  helper `app/tests/visual/helpers/gastos.ts`). Suíte em **61 testes**.

## O que vem a seguir — identidade MARÉ

O dono viu 3 mockups navegáveis e **escolheu a direção 3 (Maré)**, com uma alteração:
> "gostei da maré, mas acho que o fundo pode ser completo mesmo"

Ou seja: a imersão vai até o fundo da viewport de verdade, não só atrás dos cartões.

**Mockup aprovado (fonte da verdade visual, 1001 linhas):**
`.superpowers/brainstorm/fluxo-identidade/direcao-3-mare.html` (git-ignored; as outras 2
direções e o `index.html` estão no mesmo diretório)

**Motivo do redesenho** (feedback do dono sobre o FLUXO entregue):
1. "Só o header tem água — ficou sem combinar com o resto do app."
2. "O leque ficou horrível, tudo muito junto, mal dá pra ler."

**SPEC PRONTO E VALIDADO:** `docs/superpowers/specs/2026-07-31-mare-identidade.md` (859 linhas).
Escrito por um agente Opus (que salvou o arquivo pouco antes de o limite de sessão cortá-lo —
este handoff dizia o contrário, e estava errado) e depois **validado linha a linha por um agente
Fable**, que re-derivou a geometria do Leme, conferiu os 8 testes de `leque.spec.ts` um a um e
recalculou os contrastes. **Próxima ação: plano de tarefas + implementação.** O spec cobre:
tese estética, tokens exatos (claro+escuro) do mar de fundo completo, componentes (Mar de
fundo na viewport, cartão-boia, **Fio + nós na lista** — o §1.5 nunca implementado, e o
**Leme**: quarto-de-disco com fatias grandes só de ícone + letreiro único da fatia ativa),
aplicação por tela (Gastos/Carteira/Metas/Ajustes), restrições duras (incluindo a invariante
de altura acima), riscos, e critérios de aceitação.

Depois do spec: plano, e implementação por **workflow multi-agente** (o dono autorizou modo
ultra e alternar Opus/Fable) — camada compartilhada primeiro, 4 telas em paralelo, revisão
adversarial de coerência no fim.

## Combinados com o dono (válidos para as próximas sessões)

- **Cota:** janela de 5h; ele avisa a % de uso. Perto do reset, escalar o uso ao máximo —
  cota não usada se perde. (Nesta sessão o limite estourou 2×; o reset foi para 23:50.)
- **Verificação que nenhum agente pode fazer:** testar no celular real. Foi assim que os 2
  bugs apareceram, e é o passo que a suíte não substitui.
- Commits vão direto no `master`; **todo push publica** (Vercel).

## Pendências do FLUXO ainda abertas (do `ROADMAP.md` item 14)

Chips de período no Respiro (a prop `children` do `Reservatorio` existe e nunca é usada),
feixe direcional do leque, destaque temporário do lançamento novo na lista, e a limitação
assumida: com o header compacto, as setas de mês saem do alcance de teclado/leitor de tela.
O **fio** vira protagonista na Maré — sai da lista de pendências ao ser implementado.
