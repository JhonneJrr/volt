# Metas de receita — o orçamento também para ganho

**Data:** 2026-09-02 · **Microprocessos:** `1.2` metas e budget, `2.6` orçado ×
realizado · **Caminho:** bounded (fluxo existente: `OrcadoXRealizado.tsx`,
`OrcadoCompacto.tsx`, `OrcamentoPage.tsx`, `agregarOrcadoPorCentro`).
Brainstorm em 02/09, decisões do dono via AskUserQuestion. TDD mínimo (ordem
do dono: "corta os vários testes, foca em ganhar tempo"): **um** unit, **um**
browser. **Fila:** depois da FitaCaixa (`2026-09-02-fita-caixa-arrastar.md`),
nunca em paralelo (contenção do Playwright).

## Pedido do dono

"Orçamento ficou só para custo e gastos. Que tal o orçamento ser para ganho
também? Empresas têm metas a bater, e assim eles podem acompanhar."

## Decisões

| Pergunta | Decisão |
|---|---|
| Granularidade | por **categoria de receita + setor + mês**, mesmo molde do teto de gasto — **zero backend** (`orcamentos.limite` já aceita qualquer categoria; só o front filtrava `tipo === 'despesa'`) |
| Página Orçamento | **dois cartões**: "Tetos de gasto" (o de hoje) e "Metas de receita" |
| Painel | cartão compacto ganha **uma linha de meta no rodapé**, somando a empresa |

## Desenho

1. **Agregação** (`lib/agregacao.ts`): `agregarOrcadoPorCentro(orcamentos, itens, categorias)`
   passa a separar por `categoria.tipo`. Devolve por centro
   `{ setorId, orcadoCent, realizadoCent, metaCent, alcancadoCent }` — os dois
   primeiros exatamente como hoje (decisão antiga do dono: "a soma não pode
   mudar"; categoria de despesa continua lendo `agregado.despesa`); os dois
   novos somam `limite` das categorias de **receita** e `agregado.receita`.
   Categoria desconhecida (lista ainda em voo) conta como despesa, como hoje.
   **Um unit** em `dre-agregacao.spec.ts`: um centro com um teto (despesa) e
   uma meta (receita) no mesmo mês devolve os quatro números certos.
2. **`OrcadoXRealizado.tsx`** ganha a prop `lado: 'gasto' | 'receita'`:
   - `gasto`: título "Tetos de gasto", botão "Definir teto", categorias de
     despesa, barra e textos **idênticos** aos de hoje (estouro hachurado,
     alerta a 75%), rodapé "N de M centros dentro do orçado".
   - `receita`: título "Metas de receita", botão "Definir meta", categorias de
     receita, campo do formulário rotulado "Meta". Barra `bg-accent-soft`
     abaixo da meta; **`bg-positive` cheia** ao bater ou passar (largura
     100%, nunca a hachura vermelha). Texto: "X% da meta — faltam R$ Y" /
     "meta batida — R$ Y acima". Alerta (`text-alerta`, barra `bg-alerta-soft`)
     só quando `dia do mês ativo ≥ 20` E abaixo de 50% — para não gritar no
     dia 3. Rodapé "N de M setores com a meta batida". Vazio: "Nenhuma meta
     definida para {mês}."
   - Blocos: só centros que têm orçamento daquele lado (um setor com teto e
     sem meta aparece só no cartão de gasto).
3. **`AddOrcamentoDialog.tsx`**: prop `rotuloValor?: string` (padrão o de hoje;
   "Meta" no lado receita) e o texto do vazio de categorias por lado. Nada
   mais muda nele (é compartilhado com o app pessoal — cuidado).
4. **`OrcamentoPage.tsx`**: renderiza os dois `OrcadoXRealizado` (gasto em
   cima, receita embaixo), mesmas queries de hoje.
5. **`OrcadoCompacto.tsx`** (Painel): recebe `categorias` (o Painel já as
   busca); rodapé ganha a linha "Meta de receita: R$ X de R$ Y (Z%)" somando
   `metaCent/alcancadoCent` de todos os centros, verde ao bater; a linha
   **some** quando `metaCent === 0` no mês. Os 4 blocos do cartão continuam
   sendo só de gasto.

## Teste de browser: um de FUMAÇA só

Decisão do dono (02/09): "testes bem menores; o resto eu testo no browser".
`tests/visual-empresa/metas-de-receita.spec.ts`, rede mockada como o spec
existente do orçado × realizado, UMA prova: com uma meta de receita batida
no mês, o cartão "Metas de receita" aparece e mostra "meta batida". Nada de
Painel, nada do cartão de gasto, nada de formulário. O dono valida à mão:
criar meta pela tela, "faltam R$ X" abaixo, linha no Painel. Testes
existentes do orçamento só se ajustam se quebrarem (a assinatura de
`agregarOrcadoPorCentro` muda — o `spec` unit dela precisa do terceiro
parâmetro).

## Fecho

`lint`, `build`, três suítes em série, push com portão verde (autorização
permanente). Atualizar `RETOMAR-AQUI.md` e a memória da temporada.
