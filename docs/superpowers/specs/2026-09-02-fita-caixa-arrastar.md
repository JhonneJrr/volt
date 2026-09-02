# FitaCaixa — arrastar, data do lançamento e clique que leva ao lançamento

**Data:** 2026-09-02 · **Microprocesso:** `13.1` lançamentos · **Caminho:**
bounded (fluxo existente: `features/empresa/components/graficos/FitaCaixa.tsx`,
consumida por `PainelPage.tsx`). Brainstorm feito em 02/09; decisões do dono via
AskUserQuestion. Implementar direto, TDD enxuto (unit na pura + 1 browser).
**Fila:** depois da fase Perfil (`2026-09-02-perfil-design.md`), nunca em
paralelo com ela (contenção do Playwright).

## Pedido do dono (02/09)

"A fita só anda numa direção e só mostra a hora. Com muitos lançamentos, achar
um seria chato. Quero arrastar para a esquerda/direita com o mouse, e clicar
num lançamento me joga para a aba Lançamentos certinha naquele lançamento."

## Decisões

| Pergunta | Decisão |
|---|---|
| Quantos itens | os do **mês ativo**, até **40** (fita de recentes, não busca — buscar é na aba Lançamentos) |
| Data mostrada | **data do lançamento** (`data`, competência) em dia + mês curto ("12 AGO"); sem hora. Ordenação segue por `criado_em` desc |
| Marquee × arrastar | anda sozinho; hover/foco pausa; arrastar (mouse ou dedo) rola e **fica onde deixou**; ao sair, retoma dali |
| Clique | link para `/empresa/lancamentos?item=<id>`; arrasto > ~6px cancela o clique |

## Desenho

1. **Fonte** (`PainelPage.tsx`): trocar `janela.data` por `transacoesDoMes.data`
   (a consulta do mês ativo que a página já faz — nenhuma query nova), ordenar
   por `criado_em` desc, `slice(0, 40)`. Função pura `itensDaFita(itens)` em
   `lib/agregacao.ts` (ou `lib/fitaCaixa.ts`): ordena, limita, e devolve o
   rótulo de data via `formatDiaMes` (`lib/format.ts`, a mesma da lista).
   Unit: ordem, teto de 40, rótulo.
2. **Movimento** (`FitaCaixa.tsx`): o marquee CSS (`.fita-marquee`, `index.css`)
   sai. O container vira `overflow-x: auto` com barra escondida; um
   `requestAnimationFrame` avança `scrollLeft` (~30 px/s) enquanto não está
   pausado. Pausa: `pointerenter`, `focusin`, ou arrasto em curso. Arrasto:
   `pointerdown` guarda a posição, `pointermove` ajusta `scrollLeft`,
   `pointerup` solta (com `setPointerCapture`); no toque, a rolagem nativa já
   serve — não interceptar. Loop: lista duplicada (como hoje); quando
   `scrollLeft` passa da metade da largura, subtrai a metade (e o inverso ao
   arrastar para trás de 0). `prefers-reduced-motion`: sem rAF, sem cópia
   duplicada, rolável e arrastável do mesmo jeito.
3. **Clique** (`FitaCaixa.tsx`): cada `<li>` envolve um `<Link>` para
   `${paths.empresaLancamentos}?item=${t.id}`. Se entre `pointerdown` e
   `click` o ponteiro andou mais que ~6px, `preventDefault` no clique.
   Itens continuam com o piso tocável de 44px (regra do projeto).
4. **Destino** (`LancamentosPage.tsx` + `ListaDeLancamentos.tsx`): mesmo
   mecanismo do `?novo=1` de hoje. `LancamentosPage` lê `?item`, passa
   `destacarId` para a lista; a lista põe `data-id={t.id}` em cada `<li>` e,
   quando `destacarId` bate, faz `scrollIntoView({ block: 'center' })` e
   aplica um anel `ring-2 ring-accent` por ~2 s (com `motion-reduce` sem
   transição). A página remove o parâmetro da URL depois de destacar (como
   faz com `novo`). Como a fita é do mês ativo, o mês já é o certo — não há
   troca de mês nesta fase; se um dia a fita cruzar meses, `useMesAtivo`
   precisa de um `irPara(ano, mes)` (registrar como nota, não fazer agora).
   Item que não está na lista (apagado, filtro de quinzena/categoria): nada
   acontece além de limpar o parâmetro — nunca erro.

## Testes (MÍNIMO — ordem do dono 02/09: "corta os vários testes, foca em ganhar tempo")

- **Um** unit: `itensDaFita` — ordem, teto de 40 e rótulo "12 AGO" a partir
  de `data`, num teste só.
- **Um teste de FUMAÇA só** (decisão do dono, 02/09: "testes bem menores;
  o resto eu testo no browser"): `tests/visual-empresa/fita-caixa.spec.ts`,
  rede mockada como `painel-hub.spec.ts`, UMA prova: a fita mostra "12 AGO" e
  a descrição do item (âncora), e clicar nele leva a
  `/empresa/lancamentos?item=<id>` com a linha `data-id` visível. **Sem
  simular arrasto nem ponteiro.** O dono valida à mão: pausa no hover,
  arrastar rola e retoma, arrastar não abre nada. Testes existentes que leem
  a fita só se ajustam se quebrarem.

## Fecho

`lint`, `build`, três suítes em série (pisos: os do fecho da fase Perfil).
Commit único ou dois (fita / destino), push com portão verde. Atualizar
`RETOMAR-AQUI.md` e a memória `project_volt_fase_perfil.md` (ou criar nota
própria).
