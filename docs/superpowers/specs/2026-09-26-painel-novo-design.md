# Painel novo do Volt Empresa — o que pede ação hoje, e os números de cada área

**Data:** 26/09/2026 · **Base:** worktree `contas`, branch `worktree-contas`, HEAD `ba23570`
(= `origin/master` + 1 commit de docs com as propostas visuais, a pesquisa e o inventário)
· **Migrations desta fase:** `0072` e `0073` (a última aplicada em produção é a `0071`)
· **Status:** **revisão 3, 27/09** — sobre o commit `b0631b7` (revisão 2). Na revisão 2, as
vinte recomendações da §13 foram **aceitas pelo dono** (D13–D32, §2.1) e os dez achados da
auditoria externa foram consertados (§14.1). Na revisão 3, o dono fechou a última pendência
(D33) e os cinco achados da re-auditoria do Codex foram consertados (§14.1). **Nada aberto para
o dono.** Pronta para o plano.

**Microprocessos** (`docs/MAPA-DE-PROCESSOS.md`): o Painel atende **`12.5` fluxo de caixa** e
**`2.5` forecast e previsibilidade** (linha "Painel" da tabela de abas, `MAPA:28`). Ele
**resume**, sem cobrir processo novo: `12.1`, `12.3`, `12.4`, `2.1`/`2.6`, `2.3`, `4.2`/`4.7`,
`5.1`/`5.3`/`5.6`, `6.2`/`6.4`, `9.3`, `10.2`/`10.4`, `8.2`/`8.3`/`8.6`, `1.5` e `13.1`. O placar
do mapa **não muda** com esta fase (ver §12, nota sobre o `9.3`).

**Entradas lidas:** `docs/superpowers/mockups/2026-09-26-painel-novo/` inteiro (propostas A, B e
**B2 aprovada**, as notas, os dois briefs, `pesquisa-mercado.md`, `inventario-codigo.md`); a
spec e o plano da Escala 1 no worktree `escala`
(`2026-09-15-escala1-totais-e-paginacao-design.md`, `...-levantamento-truncamento.md`,
`docs/superpowers/plans/2026-09-15-escala1.md`); e o código e as migrations citados com
`arquivo:linha` ao longo do texto, **lidos no HEAD `ba23570`**.

---

## Sumário

| § | Assunto |
|---|---|
| 1 | O problema, medido |
| 2 | Decisões do dono (D1–D12, e D13–D33 de 27/09) — fechadas, não reabrir |
| 3 | Escopo: o que entra, o que fica fora e o tamanho declarado |
| 4 | Pesquisa de mercado — o que sustenta cada decisão, e onde não há evidência |
| 5 | Arquitetura: página, registro de blocos, faixa Hoje, personalização, recolher |
| 6 | Dados: cada número e cada item da faixa Hoje, com fonte, fórmula, verbo, escopo e prova do corte |
| 7 | Migrations `0072` e `0073`, rollback, asserções e aplicação em produção |
| 8 | Front: componentes, hooks, o sistema de motion, a tradução da B2, acessibilidade, tema escuro, destinos |
| 9 | Estados |
| 10 | Testes, roteiro manual e portão |
| 11 | Riscos, em ordem de dano |
| 12 | Dívidas que a fase abre (312 em diante) e o que a Escala 1 passa a cobrir |
| 13 | Decisões — as vinte da revisão 1 e a da revisão 2, todas fechadas em 27/09 |
| 14 | Divergências registradas (spec × B2 × Escala 1) e os achados das duas auditorias |

---

## 1. O problema, medido

O Painel de hoje (`app/src/features/empresa/pages/PainelPage.tsx`) só mostra **números
financeiros**, e todos eles saem de **soma no navegador sobre lista crua**:

1. **O hero, o Mini-DRE, o gasto por setor, o orçado × realizado e a fita** somam o mesmo
   `transacoesDoMes = useTransacoes({ dataInicio, dataFim })` (`PainelPage.tsx:102`,
   `:104-107`, `:270`, `:276`, `:290`, `:118`). O acumulado do ano e o rio fazem a sua
   `useTransacoes` de 12 e de 6 meses (`blocosDeTendencia.tsx:28-32`, `:146-150`), e a
   projeção soma a view `titulos_em_aberto` inteira (`blocosDeCaixa.tsx:23-33`).
   **O PostgREST corta em 1.000 linhas sem erro** (`max_rows: 1000`, medido em 15/09 pela
   Management API — plano da Escala 1, D19), e `.limit()` não vence esse teto. Passando de
   1.000 lançamentos no mês, **o saldo do mês fica errado, calado**. A barra de status conta
   lançamentos pelo `length` da mesma lista (`PainelPage.tsx:160`).
2. **O Painel não diz o que pede ação.** Nenhuma área manda pendência para ele: título
   vencido, chamado com SLA estourado, contrato no prazo de aviso, pedido com desconto a
   aprovar — tudo isso só aparece se a pessoa entrar em cada aba.
3. **Oito módulos de negócio não aparecem no Painel.** Comercial, Vendas, Contratos,
   Faturamento e Suporte não têm bloco, e Caixa aparece só como agenda.

O dono decidiu, em 26/09, que o Painel faz as duas coisas: **em cima, o que pede ação hoje
em todas as áreas; embaixo, os números de cada área** (D1). A direção visual aprovada é a
**proposta B2** (D12).

---

## 2. Decisões do dono — fechadas, não reabrir

A fala literal está entre aspas quando o registro a guardou. Quando não guardou, a coluna
cita o registro do orquestrador (o brief desta spec, 26/09, e os dois briefs de direção
visual, que marcam o conteúdo como *"decidido com o dono — não reabrir"*).

| # | Decisão | Fala / registro |
|---|---|---|
| D1 | O Painel faz **as duas coisas**: no topo, o que pede AÇÃO hoje em todas as áreas (faixa "Hoje"); embaixo, os NÚMEROS de cada área | Registro: *"O Painel é a tela que se abre de manhã. Faz DUAS coisas: em cima, o que pede AÇÃO hoje em todas as áreas; embaixo, os NÚMEROS de cada área"* (`brief-direcao-visual.md:37-38`) |
| D2 | Estrutura: cabeçalho (mês ativo global com anterior/próximo + **Personalizar**) → faixa **Hoje** (só pendência > 0, por urgência, cada item leva à fila filtrada no módulo; vazio = *"nada pedindo ação hoje"*) → **blocos por área** na ordem do fluxo (Resultado e caixa do mês → Caixa → Resultado → Comercial → Vendas → Contratos → Faturamento → Suporte → Orçamento → Consultor → Últimos lançamentos) → modo Personalizar | Registro (Seção 1 aprovada; `brief-direcao-visual.md:42-76`) |
| D3 | Abordagem de dados **B**: **uma** agregação de banco **por módulo**; cada bloco chama a sua (bloco escondido não busca — `PainelPage.tsx:75-88`); a faixa Hoje junta as dos módulos que o cargo vê, em paralelo; reutilizáveis depois na aba do módulo. **Como a spec a lê (revisão 2):** *cada bloco lê UMA resposta*. Os blocos 1 e Resultado são a mesma fonte (as transações do mês), então **compartilham** a resposta de `totais_do_painel` — o gasto por setor entra nela como parte (§6.2), em vez de o Resultado fazer uma segunda chamada | Registro (abordagem B aprovada) |
| D4 | Conteúdo de cada bloco e o que cada área manda para a faixa Hoje: a tabela da §6 | Registro (Seção 2 aprovada) |
| D5 | Cada cargo só vê os blocos **e os itens da faixa Hoje** dos módulos em que tem `ver_<modulo>` — a régua da fase Hierarquia (aba, rota e linha do banco na mesma régua). O hero de saldo não tem verbo | Registro; a régua é a D1 da spec `2026-09-22-hierarquia-ver-por-modulo-design.md` |
| D6 | Nasce **recolhível**: seta, resumo de uma linha que diz **o mesmo** que o corpo aberto (regra de ouro da fase 1), "recolher tudo / expandir tudo". O recolher nas **outras** abas é fase separada | Registro; regra de ouro em `2026-09-21-recolher-expandir-design.md:302-303` |
| D7 | **Personalização como no mercado**: esconder, reordenar (arrastar + alternativa por teclado), trazer de volta, restaurar padrão; **guardada no banco por pessoa e por empresa** (vale entre aparelhos). O estado recolhido do Painel vai junto. Contas segue com o recolher local da fase 1 por ora — a divergência vira dívida | Registro |
| D8 | O gráfico atual (hero com saldo do mês + rio de 6 meses) **fica, polido**, como 1º bloco | Registro: *"O dono GOSTA do gráfico atual (o card de cima com saldo do mês e o 'rio' de 6 meses) — ele fica, POLIDO, não substituído"* (`brief-direcao-visual.md:31-33`) |
| D9 | **Motion é requisito central**: chegada em cascata < 1,2 s; números contam quando **aparecem** e rolam quando mudam; gráficos desenham em cascata, morph na troca de dado, mira e etiqueta que seguem o ponteiro; troca de mês desliza no sentido do tempo; faixa Hoje viva; recolher com mola e o número-chave viajando entre corpo e resumo; personalizar com FLIP; esqueleto que vira o dado sem pular. Movimento contínuo **só onde significa algo**: partículas do rio (**entradas e saídas em sentidos OPOSTOS**) e SLA em risco. Flash pelo **bom/ruim**. `prefers-reduced-motion` desliga tudo (fades curtos, valores prontos) **e é testado**. Só `transform`/`opacity` no layout (exceção: a curva dentro do SVG). Biblioteca nova: `motion` | *"quero um painel com bastante motion"* (`brief-direcao-visual.md:82`); *"deixar os graficos bem fluidos com bastante motion, numeros que são exibidos na tela com motion quando aparecem, deixar a tela da pendencia mais legal"* (`brief-refino-B2.md:4-6`); sentidos opostos: decisão do dono registrada no brief desta spec |
| D10 | O Painel novo **assume os totais do Painel da Escala 1**; a Escala 1 fica depois só com paginação e as outras telas | Registro |
| D11 | **Fora**: Consultor com detecções B2B (dívida); notas fiscais (não existem; `11.4`/`11.6` fechados pelo dono); Metas como área (não é módulo da Empresa — metas de receita vivem em Orçamento) | Registro; `MAPA:91`; `0071_ver_por_modulo.sql:363-372` |
| D12 | Direção visual: **proposta B2** (a B com o motion da A), como **referência a traduzir** para os tokens e componentes do Volt, nunca código a colar (`docs/HARNESS.md` §11.3) | *"gostei mais da B, mas a A tem mais motion correto? podemos aderir isso para a B?"* (`brief-refino-B2.md:4-5`) |

### 2.1 Decisões de 27/09 — as vinte recomendações da revisão 1, aceitas

O dono **aceitou todas as recomendações** da §13 da revisão 1, em três blocos — faixa Hoje
(D14, D15, D16, D21, D22, D23, D24, D32), números (D13, D17, D18, D19, D25, D26, D27, D31) e
interação (D28, D29, D30) — e **confirmou** a D20 (mesmo período). Registro do orquestrador,
27/09: *"aceitou a recomendação"*, em todas. Numeração: a antiga "decisão aberta N" é a
**D(N+12)**. A **D33** fechou, no mesmo dia, a única confirmação que a revisão 2 abriu (§13.2).

| # | Decisão (27/09, dono aceitou a recomendação) | Onde vira contrato |
|---|---|---|
| D13 | Polaridades do bom e do ruim: a lista da B2 (sobe ruim — saídas, despesa, gasto por setor, contratos a vencer em 90 dias, chamados em risco e estourados, pendências do Hoje; neutros em roxo — comissões, a faturar, horas a faturar, % de cada setor, chamados no prazo; o resto sobe bom) | §8.8 |
| D14 | Régua de urgência em três trilhas, com "a receber nos próximos 7 dias" em **Em risco** | §5.4 |
| D15 | O contador de cada trilha conta **filas**, não itens | §5.4 |
| D16 | "Em jogo": valor **só por item**; a trilha mostra só a contagem | §5.4 |
| D17 | Valor das horas a faturar: o `valor_hora_avulsa` configurado e o `valor_excedente` dos fechamentos; sem valor configurado, sem valor | §6.8 |
| D18 | Um número conta **uma vez por valor**; expandir de novo não reconta, só a chave viaja | §8.3 |
| D19 | Flash em todo número que muda, pela polaridade; neutros em roxo | §8.3, §8.8 |
| D20 | Comparação pelo **mesmo período** do mês anterior, com o recorte no rótulo (confirmada) | §6.1 |
| D21 | Placar "zerar a faixa" **guardado no banco**, na linha de preferências (vale entre aparelhos) | §5.4, §7.1 |
| D22 | Janela de **7 dias** no Hoje; Contas ganha o filtro "próximos 7 dias"; as faixas de aging não mudam | §6.10, §8.9 |
| D23 | **Contrato vencido sem renovação** e **encerramento vencido** entram no Hoje, na trilha **Atrasado** | §5.4, §6.10 |
| D24 | Pedido "esperando aprovação" **exclui o rascunho cujo autor já tem `aprovar_desconto` ou é o dono** | §6.6 |
| D25 | Chamado aguardando o cliente é o **quarto segmento, neutro**, no bloco Suporte | §6.9 |
| D26 | Contrato de **cobrança única fica fora** da receita recorrente | §6.7 |
| D27 | **Sem variação** "vs mês anterior" em estoques nesta fase | §6.1 |
| D28 | A régua de meses da B2 fica na barra do Painel, **clicável**, ligada ao mesmo mês global; o seletor da topbar continua | §5.1, §8.5 |
| D29 | No toque, tocar no gráfico **abre o módulo** (sem mira) | §8.3 |
| D30 | **Sem alternador** "menos movimento" dentro do app nesta fase | §3.2 |
| D31 | "Faturado no mês" é o **bruto emitido** (nota de crédito não abate) | §6.8 |
| D32 | Item do Hoje segue a **régua do `ver`** (D5), mesmo para quem não tem o verbo de ação. *Leitura (revisão 3):* o `ver` que conta é o que a **fila de destino** exige; duas filas exigem mais que o `ver` do módulo (cobranças a faturar: `ver_contratos`; horas a faturar: `faturar`) | §5.4 |
| D33 | **Fila de destino com mais linhas do que cabe numa consulta:** nesta fase, só o aviso *"Mostrando N de M"*; a paginação completa fica na Escala 1 (27/09, o dono escolheu a recomendação da §13.2 da revisão 2) | §8.9 |

**O que essas decisões acrescentaram ao escopo** (medido em §3.3): D21 põe uma coluna e uma
RPC de gravação atômica do placar; D23 põe dois tipos de item (a faixa passa de dezesseis para
**dezoito**) e dois valores novos no filtro de Contratos; D24 põe uma perna no SQL do item de
Vendas; D28 põe `irPara(ano, mes)` no contexto do mês ativo.

**Duas decisões de fases anteriores que esta spec herda e respeita:** Hierarquia D2 (*"Painel
visível a todos, bloco a bloco pelo verbo"*) e a aceitação dela (*cargo só com Consultor →
"Painel (esvaziado), Lançamentos e Consultor"*); e `impeccable` como única skill de interface
(`CLAUDE.md`, seção Skills).

---

## 3. Escopo

### 3.1 O que entra

1. **Faixa Hoje** com dezoito tipos de item vindos de seis módulos (§6.10), em três
   trilhas de urgência (§5.4), atualização ao vivo, animação de entrada, saída e travessia, e
   o placar "zerar a faixa" (D21).
2. **Onze blocos** na ordem da D2, cada um com número-líder, linhas de razão, gráfico quando
   houver, resumo recolhido e link para o módulo.
3. **Nove funções de agregação** no banco (§7.2): as três que a Escala 1 desenhou para o
   Painel (`totais_do_painel`, `gasto_por_setor`, `orcado_versus_realizado`) e seis resumos por
   módulo (`resumo_de_contas`, `resumo_comercial`, `resumo_de_vendas`, `resumo_de_contratos`,
   `resumo_de_faturamento`, `resumo_de_suporte`).
4. **Personalização no banco**: tabela `preferencias_do_painel` (uma linha por pessoa e
   empresa), com ordem, escondidos, recolhidos e o placar do dia, mais a RPC
   `registrar_placar_do_hoje`, que grava o placar sem perder o que outro aparelho gravou (D21).
5. **Recolher animado** com o número-chave viajando entre corpo e resumo, evoluindo o
   `Recolhivel` da fase 1 sem quebrar a tela de Contas.
6. **O sistema de motion** (tokens, contador de números, observador de aparição, provedor de
   movimento reduzido, esqueleto, frente do tempo, partículas do rio) e as bibliotecas `motion`
   e `@dnd-kit/sortable`.
7. **Destinos filtrados nos módulos**: seis telas passam a aceitar o filtro da fila pela URL,
   para que cada item do Hoje abra a lista certa, e mostram *"Mostrando N de M"* quando a lista
   chega menor que a contagem do banco (§8.9).
8. **A fita "Últimos lançamentos" com consulta própria e limitada** (40 linhas), no lugar de
   recortar a lista do mês.
9. **Migração dos testes do Painel atual** que afirmam a estrutura que muda (§10.4).

### 3.2 O que fica fora, com motivo

| Fora | Motivo |
|---|---|
| Consultor com detecções B2B | D11. Continua a dívida 264 (a campanha do Consultor, pausada) |
| Notas fiscais no Hoje | D11. Não existe nota no banco (`11.4`/`11.6` 🚫 no mapa) |
| Metas como área | D11. Metas de receita vivem em `orcamentos`; o bloco Orçamento já as mostra |
| Recolher persistido no banco nas **outras** abas | D6/D7: fase separada. Contas segue local; dívida 312 |
| Variação "vs mês anterior" em **estoques** (receita recorrente, vigentes, funil em aberto, chamados abertos, saldo em conta) | O banco não guarda o estado passado dessas coisas (a etapa de uma oportunidade há 30 dias, a situação de SLA de um chamado há 30 dias). Reconstruir por data daria número que ninguém apurou. D27; dívida 313 |
| Placar histórico "dias com a faixa zerada", mira por arrasto no celular | Ficaram de fora da própria B2 (`proposta-B2-notas.md:109-114`); dívidas 318 e 319 |
| Paginação das listas das outras telas (inclusive das filas de destino do Hoje) | É a Escala 1 (D10). Nesta fase o destino só **declara** quando a lista chegou menor que a contagem do banco — *"Mostrando N de M"*, o molde que Contas já usa (§8.9); a paginação que traz as M linhas é a Escala 1. Dívida 317 |
| Um estado "enviado para aprovação" no pedido | Mudaria o fluxo de Vendas; o Hoje usa a regra de alçada que já existe (§6.6). Dívida 314 |
| Alternador "menos movimento" dentro do app | D30. A D9 fala em `prefers-reduced-motion`; o alternador da B2 era controle de protótipo (`brief-refino-B2.md:73-80`) |

### 3.3 O tamanho, declarado

A fase é grande, e isso está aceito. **Não há corte de escopo nesta spec.**

| Item | Quantidade |
|---|---|
| Migrations | **2** (`0072_preferencias_do_painel.sql`, `0073_agregacoes_do_painel.sql`) + **2** rollbacks |
| Tabela nova | **1** (`preferencias_do_painel`, 4 policies, 1 gatilho de carimbo, checks de forma, coluna do placar) |
| RPCs públicas novas | **10**: 9 de leitura (3 herdadas da Escala 1 + 6 resumos por módulo) + 1 de escrita (`registrar_placar_do_hoje`, D21) |
| Funções auxiliares novas | **4**: `ids_de_bloco_validos` (na `0072`, **com** `execute` para `authenticated` — o `check` da tabela a chama como quem grava, §7.1); `em_centavos`, `fuso_do_espaco`, `mensalizar_valor` (na `0073`, sem grant) + a função do gatilho de carimbo |
| Índices | até **6** candidatos, criados só os que o `explain` do plano mostrar necessários (§7.2.4) |
| Enum/verbo novo | **nenhum** (`permissoes.spec.ts` não muda de regra) |
| Bibliotecas novas | **2** (`motion`, `@dnd-kit/sortable`) |
| Componentes novos ou reescritos | ~**42** arquivos: 11 blocos, 5 da faixa Hoje (com o placar), 8 do sistema de motion, 4 do modo Personalizar, o `Recolhivel` evoluído, o aviso compartilhado "Mostrando N de M", a página, serviços, hooks, leitores e puras |
| Telas de outros módulos tocadas | **6** (os destinos filtrados da §8.9: Contas com **quatro** parâmetros — `faixa`, `cartoes`, `conciliacao` e o `aba` que já existia —, e o aviso de lista parcial nas seis listas que podem ser cortadas) + o contexto do mês ativo (`irPara`, D28) |
| Testes | ~**15** arquivos unit (inclui o teste-armadilha dos destinos), **2** arquivos PGlite (~95 casos), **1** fumaça de browser, ~**12** specs visuais migrados, roteiro manual de 5 passos |
| **Tarefas estimadas no plano** | **18 de execução + 1 de aplicação em produção** (lista em §10.7) — as decisões de 27/09 e os consertos da auditoria cabem nas tarefas que já existiam, que ficam maiores (T1, T2, T4, T5, T8, T13 e T16) |

É **maior que a fase Hierarquia** (12 tarefas) em front e **comparável à Fiscal** em SQL.

---

## 4. Pesquisa de mercado — o que sustenta cada decisão de desenho

Fonte única: `docs/superpowers/mockups/2026-09-26-painel-novo/pesquisa-mercado.md`, que marca
cada afirmação como **LIDO** (página aberta) ou **SNIPPET** (só resultado de busca). Mais as
fontes já lidas na fase Hierarquia (spec de 22/09, §3), quando o ponto é visibilidade por
módulo. **SNIPPET é pista, não fato**, e está marcado assim abaixo.

| Decisão de desenho | O que sustenta | Força | Fonte |
|---|---|---|---|
| **D1** — separar "o que pede ação" dos números | NetSuite: portlet **Reminders**, "um reminder toda vez que a busca salva tem resultado novo", com exemplos de contratos vencendo em 30 dias e atraso de fornecedor | LIDO | https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4373525526.html |
| | Stripe: a Home mostra **disputas não resolvidas e verificações pendentes** na mesma tela dos gráficos | LIDO | https://support.stripe.com/questions/dashboard-home-page-charts-for-business-insights |
| | QuickBooks Online: Home dividida em **"Get things done"** e **"Business overview"** | SNIPPET | https://quickbooks.intuit.com/community/other-questions-9/how-do-i-customize-or-change-the-dashboard-view-in-quickbooks-online-96461 |
| **D2/D4** — blocos por **área de negócio** | Zoho Books: painéis nomeados por área (Sales, Receivables, Payables, Purchases and Expenses) | LIDO | https://www.zoho.com/us/books/help/home/custom-dashboards.html |
| | NetSuite: KPIs por área operacional (saldo bancário, despesas, receita, a pagar) | LIDO | https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4373525526.html · https://www.anchorgroup.tech/customizing-netsuite-dashboards |
| | Omie: saldo de caixa separado de a pagar/receber no Resumo Financeiro | LIDO | https://ajuda.omie.com.br/pt-BR/articles/9260936-visualizando-e-entendendo-o-resumo-financeiro |
| **D2** — período **global** (o mês ativo vale para a tela inteira) | Stripe: um seletor de período, um de granularidade e um de comparação, **os três afetando todos os gráficos** | LIDO | Stripe, acima |
| | Omie: setas ao lado da data mudam o resumo inteiro | LIDO | Omie, acima |
| | ⚠️ Divergência de mercado: Zoho e NetSuite têm período **por widget**. Não há vencedor; o dono escolheu global | LIDO | Zoho, NetSuite, acima |
| **§6.1** — comparação com período anterior | Stripe: "um terceiro [seletor] escolhe um range de comparação"; NetSuite: cada KPI tem período e período de comparação | LIDO | Stripe, NetSuite, acima |
| | ⚠️ **"Mesmo período do mês anterior"** (1–26/09 contra 1–26/08) é a orientação do brief. **A pesquisa não traz texto dizendo "same period"** — confirma que a comparação existe, não o recorte | lacuna | — |
| **D5** — bloco some sem a permissão do módulo | Conta Azul: blocos da Visão geral somem sem o módulo | LIDO na fase Hierarquia | https://ajuda.contaazul.com/hc/pt-br/articles/115007759147-Visao-geral |
| | Omie: "os módulos disponíveis serão exibidos conforme configurado pelo administrador" | SNIPPET | https://ajuda.omie.com.br/pt-BR/ |
| | Mercado converge em **esconder o que a permissão não cobre**, não em painel diferente por cargo (HubSpot controla acesso por dashboard) | LIDO | https://knowledge.hubspot.com/dashboards/manage-your-dashboards |
| **D6** — recolher mantendo a barra de título | NetSuite distingue **minimize** (adia carregamento) de **collapse/expand** (só a barra de título fica visível). O Volt adota o *collapse*, e acrescenta o resumo de uma linha | conceito consistente; texto exato SNIPPET | https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/subsect_95114256860.html |
| **D7** — esconder, trazer de volta, reordenar arrastando | NetSuite (Personalize, arrastar entre colunas), Zoho (arrastar para reordenar, remover), HubSpot (arrastar, adicionar/remover), Stripe (Add/Edit → marcar/desmarcar → Done) | LIDO nos quatro | acima |
| | QuickBooks: "Customize → Add or remove widgets", arrastar | SNIPPET | https://quickbooks.intuit.com/community/reports-and-accounting-5/how-do-i-customize-the-dashboard-and-its-widgets-in-quickbooks-online-34251 |
| | **Restaurar padrão**: o NetSuite avisa que **não há como reverter** ao layout original. O Volt oferece o que o NetSuite não oferece, por decisão do dono | LIDO | NetSuite, acima |
| | ⚠️ **Onde a preferência é guardada** (aparelho × conta) **não aparece na pesquisa**. "Vale entre aparelhos" é decisão do dono | lacuna | — |
| **§5.3/§8.9** — o número é o atalho para a fila | Omie: **o próprio número é link** — "Saldo previsto" abre o extrato já filtrado | LIDO | Omie, acima |
| | Nenhum produto pesquisado usa link isolado "ver relatório completo" no rodapé do card | lacuna declarada | `pesquisa-mercado.md:135` |
| **§5.4** — contagem por item da faixa | NetSuite Reminders mostra **contagem** por busca salva | LIDO | NetSuite, acima |
| **§8.9** — o destino diz quando a lista está incompleta | ⚠️ A pesquisa **não cobriu** como um produto avisa lista truncada. O desenho segue o molde **da casa**, já em produção na tela de Contas: *"Mostrando N de M títulos desta faixa — o total é o do banco"* (`TitulosPorFaixa.tsx:492-497`) | lacuna | — |
| **§6.0a** — blocos "de hoje" dentro de um período global | ⚠️ A pesquisa **não cobriu** widget que ignora o período da tela. A Omie separa o saldo "do dia" do gráfico dos próximos dias no mesmo resumo (LIDO), o que é a pista mais próxima; a regra da §6.0a é desenho desta spec | pista | Omie, acima |
| | ⚠️ **Trilhas de gravidade** (Atrasado / Em risco / Na fila) **não têm evidência de mercado** na pesquisa: vêm da B2, e o dono as aceitou (D14) | lacuna | — |
| **§6** — o banco agrega, o painel exibe | Stripe distingue a Home ("estimated information") dos relatórios. O Volt vai além: o Painel usa **as mesmas funções** dos módulos, então não há duas versões do número | LIDO | Stripe, acima |
| **§9** — estados vazio e erro | **Nenhum** dos onze produtos documenta o que um widget mostra sem dado ou quando falha (`pesquisa-mercado.md:129`). Os estados desta spec seguem a regra do projeto — **nunca R$ 0 fabricado** —, não o mercado | lacuna | — |
| **D9** — motion | A pesquisa **não cobriu** motion. O requisito é do dono; a obrigação de `prefers-reduced-motion` é do projeto (`CLAUDE.md`, Fase 22) | lacuna | — |
| **§6.7** — receita recorrente mensal | A pesquisa **não cobriu** a definição de MRR. A mensalização por periodicidade é decisão aprovada (D4); tratar contrato de cobrança única como fora da recorrência é a D26 | lacuna | — |

---

## 5. Arquitetura

### 5.1 A página

```
PainelPage  (rota /empresa, microprocessos 12.5 e 2.5)
├── ProvedorDeMovimento            ← lê prefers-reduced-motion num lugar só (§8.3)
│   └── LayoutGroup (motion)       ← o número-chave viaja entre corpo e resumo
│       ├── BarraDoPainel          ← régua do mês + contagem de lançamentos + Personalizar + Recolher tudo
│       ├── FaixaHoje              ← useQueries sobre os resumos dos módulos visíveis (§5.4)
│       ├── ListaDeBlocos          ← ordem efetiva = registro × vínculo × preferências (§5.2, §5.5)
│       │   └── BlocoDoPainel × N  ← Recolhivel animado + cabeçalho + corpo do bloco
│       └── ModoPersonalizar       ← quando ativo: alças, subir/descer, esconder, gaveta, concluir
```

O **mês ativo continua global**: vem de `useMesAtivo()` (`mesAtivoContexto.ts`), o mesmo que a
topbar usa (`TopbarEmpresa.tsx:60`) e que todas as telas da Empresa leem. A seta anterior/
próximo da topbar **é** o controle do cabeçalho da D2 — um estado só, e nenhuma segunda
fonte. A régua de meses da B2 entra na barra do Painel, **clicável** e ligada ao mesmo
contexto (D28): o contexto ganha `irPara(ano, mes)`, com o mesmo limite de dois meses no futuro
(`LIMITE_MESES_FUTURO`, `mesAtivoContexto.ts:25`) que `proximo()` já respeita.

**O mês desliza; o hoje fica.** O mês é global, mas **nem todo número é do mês**: a faixa Hoje,
o Caixa, os Contratos, o Consultor e as linhas de estoque de Comercial, Faturamento e Suporte
são **de hoje** e não mudam quando o mês troca. A regra completa, bloco a bloco, e como a tela
sinaliza isso estão na §6.0a.

### 5.2 O registro de blocos (fonte única)

Arquivo novo **`app/src/features/empresa/components/painel/registroDeBlocos.ts`**, puro. O
verbo **não** é repetido aqui: sai de `MODULOS` (`app/src/lib/permissoes.ts:414-436`) pelo
`modulo`, e quem decide é `podeVerModulo` (`:483-488`) — uma régua, um lugar.

| Ordem padrão | `id` | Título | `modulo` (→ verbo) | Microprocessos | Destino do título e do número-líder | Número-chave (o que viaja ao recolher) |
|---|---|---|---|---|---|---|
| 1 | `resultado_caixa` | Resultado e caixa do mês | — (base, sem verbo; partes internas gateadas por verbo, §6.2 e §7.2.2) | `12.5`, `2.5` | `/empresa/analises` | saldo do mês |
| 2 | `caixa` | Caixa | `contas` → `ver_contas` | `12.1`, `12.3`, `12.4`, `12.5` | `/empresa/contas` | total em contas (efetivado) |
| 3 | `resultado` | Resultado | `dre_analises` → `ver_dre_analises` | `2.3` | `/empresa/dre` | resultado do mês |
| 4 | `comercial` | Comercial | `comercial` → `ver_comercial` | `4.2`, `4.7` | `/empresa/comercial?aba=oportunidades` | valor em aberto no funil |
| 5 | `vendas` | Vendas | `vendas` → `ver_vendas` | `5.1`, `5.3`, `5.6` | `/empresa/vendas` | valor aprovado no mês |
| 6 | `contratos` | Contratos | `contratos` → `ver_contratos` | `6.2`, `6.4`, `9.3` | `/empresa/contratos` | receita recorrente mensal |
| 7 | `faturamento` | Faturamento | `faturamento` → `ver_faturamento` | `10.2`, `10.4`, `8.6` | `/empresa/faturamento` | faturado no mês |
| 8 | `suporte` | Suporte | `suporte` → `ver_suporte` | `8.2`, `8.3` | `/empresa/suporte` | % dentro do SLA no mês |
| 9 | `orcamento` | Orçamento | `orcamento` → `ver_orcamento` | `2.1`, `2.6` | `/empresa/orcamento` | "x de 4" centros dentro do teto |
| 10 | `consultor` | Consultor | `consultor` → `usar_consultor` | `1.5` | `/empresa/consultor` | — (o insight é texto; §14.2) |
| 11 | `lancamentos` | Últimos lançamentos | `dre_analises` → `ver_dre_analises` (como hoje) | `13.1` | `/empresa/lancamentos` | valor do último lançamento |

⚠️ **O rótulo `2.4` do gasto por setor atual sai.** `GastoPorSetor.tsx:145` escreve
`codigo="2.4"`, e o mapa corrigiu isso em 15/09: *"é só o RÓTULO `2.4` sobre resultado/gasto
por SETOR; nada é calculado por contrato"* (`MAPA:223-225`). O bloco Resultado leva `2.3`.

⚠️ **"Últimos lançamentos" fica atrás de `ver_dre_analises` porque é assim hoje**
(`PainelPage.tsx:314`, e a spec da Hierarquia §6.4 decidiu a fita junto dos blocos de
tendência). A aceitação da Hierarquia (*"Painel esvaziado"* para o cargo só com Consultor)
depende disso; mudar seria reabrir decisão.

Funções puras do registro (todas com teste unit, §10.1):

- `blocosAoAlcance(vinculo)` → os `id` cujo `modulo` o vínculo vê. Com o vínculo em voo
  (`useMeuVinculo` devolve `isPending`, medido em `PainelPage.tsx:120-127`), **nenhum** bloco
  com módulo entra e o atalho "Lançar" não aparece — a mesma disciplina de hoje.
- `ordemEfetiva(registro, aoAlcance, preferencias)` → a lista final, na regra da §5.5.
- `moverBloco(ordem, id, delta)` → o "subir/descer" do teclado.

### 5.3 O bloco

Todo bloco tem a mesma casca (`BlocoDoPainel`):

- **Cabeçalho**: seta de recolher (disclosure), título (link para o módulo), rótulo do
  microprocesso (`RotuloDeMicroprocesso`, já existente) e, no modo Personalizar, as alças.
- **Corpo**: número-líder com faixa de acento, linhas de razão em mono pontilhadas, gráfico
  quando houver. O número-líder é **link** para o módulo (Omie, §4). **O cartão inteiro não é
  link**: ele contém botões (seta, gráfico focável), e um link não pode conter controles.
- **O link só existe quando o cargo vê o destino** (`podeVerModulo` do módulo da rota). O
  bloco 1 não tem verbo, mas o destino dele (Análises) exige `ver_dre_analises`: sem o verbo, o
  título é texto — um link que a guarda de rota devolve ao Painel seria um clique morto.
- **Resumo recolhido**: uma linha que sai do **mesmo objeto de dados** que o corpo desenha
  (§5.6).

### 5.4 A faixa Hoje

**Como junta os itens.** A faixa não tem consulta própria. Ela chama, com `useQueries`, **os
mesmos resumos que os blocos chamam** (mesma `queryKey`, mesmo cache do TanStack Query),
**para os módulos que o cargo vê** — e só para eles. `useQueries` aceita lista dinâmica, então
não há hook condicional. Consequência: **quando o bloco e a faixa mostram a MESMA medida, os
dois números saem da mesma resposta e nunca discordam** (o Suporte mostra "2 estourados" no
bloco e na faixa, sempre).

⚠️ **O que esta promessa NÃO cobre, e por quê.** Há um caso em que o bloco e a faixa mostram
**medidas diferentes do mesmo assunto**, de propósito: o **Faturamento**. O bloco mostra *"a
faturar em {mês ativo}"* (cobranças com vencimento no mês ativo — o recorte da aba,
`FaturamentoPage.tsx:73-77`); a faixa mostra *"cobranças a faturar até {último dia do mês
corrente}"*, **inclusive as atrasadas de meses anteriores** (o trabalho que está na mesa hoje).
Com uma cobrança de agosto ainda não faturada, em setembro o bloco diz 5 e a faixa diz 6 — e as
duas estão certas. Por isso **cada uma carrega o recorte no rótulo** (§6.8, §6.10), o bloco
mostra a linha *"atrasadas de meses anteriores: N · R$ X"* quando existir **e o mês ativo é o mês
corrente** — aí bloco + essa linha = a faixa, e a conta fecha na tela —, e a faixa diz *"(inclui
N de meses anteriores)"*. Nenhum outro par bloco × faixa usa recortes diferentes.

Bloco escondido **por preferência** não desenha, mas a faixa continua pedindo o resumo daquele
módulo: esconder o bloco não esconde a pendência (o Reminders do NetSuite é independente dos
outros portlets). Bloco sem verbo não existe e o módulo não entra na faixa (D5).

Cada resumo devolve **todos** os tipos de item do módulo, inclusive com `quantidade = 0` — é
isso que permite à faixa detectar o "resolvido" entre uma atualização e outra. A faixa mostra
só `quantidade > 0` (D2). ⚠️ **A exceção é o item de parte gateada** que o cargo não alcança
(`faturamento.cobrancas_a_faturar` sem `ver_contratos`, `faturamento.horas_a_faturar` sem
`faturar`, §6.8): ele **não vem** no array, nem com zero — um zero ali seria lido como
"resolvido".

**Os módulos que alimentam a faixa:** Contas, Comercial, Vendas, Contratos, Faturamento e
Suporte. Resultado e caixa do mês, Resultado, Orçamento, Consultor e Últimos lançamentos não
mandam item (tabela da D4).

**A régua de urgência** (pura, `features/empresa/components/painel/reguaDoHoje.ts`). Cada tipo
de item tem **trilha fixa**, e dentro da trilha a ordem é a da tabela da §6.10 (estável — a
lista não se reembaralha a cada atualização, o que o motion precisa):

| Trilha | Significado | Tipos |
|---|---|---|
| **Atrasado** | o prazo já passou | títulos a pagar vencidos · títulos a receber vencidos · cartões com fatura vencida · chamados com SLA estourado · oportunidades com fechamento vencido · contratos vencidos sem renovação · encerramentos de contrato vencidos |
| **Em risco** | vence nos próximos 7 dias, ou está perto de estourar | títulos a pagar nos próximos 7 dias · a receber nos próximos 7 dias · cartões com fatura vencendo em 7 dias · chamados em risco de estourar o SLA · chamados sem responsável · contratos no prazo de aviso de vencimento |
| **Na fila** | trabalho a fazer, sem prazo estourando | pedidos com desconto esperando aprovação · contratos em análise · cobranças a faturar · horas a faturar · conciliações abertas |

A régua é a da B2 (`proposta-B2.html:2628-2644`), aceita pelo dono (D14), com quatro
acréscimos: **a receber nos próximos 7 dias** e **cartões com fatura vencida**, que a tabela da D4
exige e a B2 não desenhou (a B2 só tinha "a pagar"), e os **dois de contrato** da D23.

**O contador de cada trilha conta filas** (tipos com quantidade > 0), não itens (D15). **A
trilha não soma dinheiro**: o valor em jogo aparece só em cada item (D16) — somar a pagar, a
receber e valor estimado de oportunidade daria um número sem significado contábil.

**Cada item** mostra área, o que é (singular/plural), quantidade, valor quando houver, e leva à
**fila filtrada** no módulo (destinos em §8.9). No foco ou no hover, a linha de área vira o
caminho: `ABRIR FILA › Contas › A pagar · vencidos` (B2). O item segue a régua do `ver` (D5,
D32): quem vê o módulo vê o item, mesmo sem o verbo de ação — o destino mostra a fila, e a aba
já esconde o botão de quem não pode agir.

**A leitura da D32, com as duas exceções nomeadas (revisão 3).** A régua da Hierarquia é *"aba,
rota e linha do banco na mesma régua"*: o `ver` que decide o item é o que **a fila de destino
exige para mostrar as linhas dela**. Em dezesseis dos dezoito tipos essa exigência é
exatamente o `ver` do módulo, e a D32 vale como está. Em **dois**, a própria linha do banco
exige mais que o `ver` do módulo — e aí **o item aparece para quem a fila de destino mostra**,
nunca para quem abriria uma fila vazia:

| Item | A fila de destino exige | Onde isso está no banco e na tela |
|---|---|---|
| `faturamento.cobrancas_a_faturar` | `ver_faturamento` (rota) **e `ver_contratos`** | as cobranças delegam a `contratos` (`contrato_cobrancas_select`, `0071:157-164`); sem o verbo, a lista da aba volta vazia (nota de domínio da spec da Hierarquia: *"quem FATURA precisa de `ver_contratos`"*) |
| `faturamento.horas_a_faturar` | `ver_faturamento` (rota) **e `faturar`** no alcance | a aba lê as horas **só** pela RPC `horas_a_faturar` (`FaturamentoPage.tsx:105`), cujo portão exige `faturar` (`0071:1389-1391`); sem o verbo, a RPC levanta `42501` e a aba não mostra hora nenhuma |

Isto **não reabre a D32**: a D32 impede esconder o item de quem **vê a fila e não pode agir**
(quem tem `ver_vendas` e não `aprovar_desconto` vê os pedidos com desconto e o item deles); as
duas exceções são casos em que a pessoa **não vê a fila**, e mostrar o item seria anunciar
pendência que o destino não exibe. Conferido item a item para os outros dezesseis: o destino
exige só o `ver` do módulo (títulos, cartões e conciliação — `ver_contas`; fila do Suporte —
`ver_suporte`; oportunidades — `ver_comercial`; pedidos — `ver_vendas`, e a regra de alçada da
D24 lê `espaco_membros` e `cargos`, que todo membro lê; contratos — `ver_contratos`). A pura
`itemAoAlcance(vinculo, id)` decide com a mesma tabela, e o banco decide igual (as duas partes
voltam `null`, §6.8).

**O placar "zerar a faixa"** (D21): *"x de y filas resolvidas"*, uma célula por fila na cor da
trilha (B2). **Resolvida** = um tipo que apareceu hoje com quantidade > 0 e depois zerou. O
estado do dia (quais tipos já apareceram, quais zeraram) é **guardado no banco**, na coluna
`placar_do_dia` de `preferencias_do_painel` (§7.1), e gravado pela RPC
`registrar_placar_do_hoje`, que **une** o que chega com o que já está gravado — dois aparelhos
abertos no mesmo dia não apagam o que o outro viu. O dia é o `hoje` do fuso da empresa, decidido
**no servidor**: virou o dia, o placar recomeça sozinho. Um tipo que apareceu e zerou sem nenhum
aparelho aberto não entra no placar (ninguém o viu); é a regra, não defeito.

### 5.5 A personalização

**Onde vive:** tabela `preferencias_do_painel` (§7.1), uma linha por `(usuario_id, espaco_id)`,
com `ordem text[]`, `escondidos text[]`, `recolhidos text[]` e o `placar_do_dia` (§5.4).
Guardada no banco, vale entre aparelhos (D7).

**A regra da ordem efetiva** (`ordemEfetiva`, pura):

1. Parte de `preferencias.ordem`, **descartando** `id` desconhecido (bloco que deixou de
   existir) e `id` fora do alcance do vínculo (verbo tirado).
2. Todo bloco ao alcance que **não** está na lista (bloco novo numa versão futura, ou verbo
   concedido depois) entra **na sua posição padrão**, contada entre os que já estão.
3. `escondidos` tira da tela e põe na gaveta "Blocos escondidos". Bloco sem verbo **não** vai
   para a gaveta: ele não existe para aquele cargo.
4. Sem linha no banco: ordem padrão, nada escondido, nada recolhido.

**O modo Personalizar** (o botão fica na barra do Painel):

- Entrar: os blocos "soltam" (erguem com sombra), cada um ganha alça de arrasto, **Mover para
  cima**, **Mover para baixo** e **Esconder** (ícone de olho). A gaveta "Blocos escondidos"
  aparece com **Trazer de volta** em cada item. A barra mostra **Restaurar padrão**,
  **Cancelar** e **Concluir**.
- As mudanças são **rascunho local** até **Concluir**, que grava (upsert). **Cancelar** (e
  `Esc`) descarta. É o fluxo "Edit → marcar → Done" do Stripe (§4).
- **Restaurar padrão** repõe **ordem e visibilidade** do padrão, no rascunho (grava ao
  Concluir). **Não** mexe em `recolhidos`: recolher tem controle próprio ("Expandir tudo").
- Arrastar: `@dnd-kit/sortable` com `PointerSensor` (só pela alça, no toque) e
  `KeyboardSensor` com `sortableKeyboardCoordinates`, anúncios em pt-BR (§8.6).

**Gravar falhou:** o rascunho volta ao estado salvo, um aviso de erro sobe (o `Avisos` da fase
de 02/09) e nada fica "meio salvo". **Outro aparelho gravou:** ao voltar à aba, a preferência é
relida e a nova ordem entra com FLIP.

### 5.6 O recolher

- Uma seta por bloco (padrão Disclosure do `Recolhivel`, `components/ui/Recolhivel.tsx:74-116`)
  e **Recolher tudo / Expandir tudo** na barra do Painel.
- **O estado vive em `preferencias_do_painel.recolhidos`**, com escrita otimista e agrupada
  (uma gravação por rajada de cliques, ~500 ms). Na primeira visita, tudo aberto.
- **O corpo continua montado** e fica em `display: none` depois da animação (a mesma trava
  `[&[hidden]]:hidden` da fase 1, `Recolhivel.tsx:111`): as consultas seguem vivas e o foco
  não entra em conteúdo invisível.
- **A regra de ouro** (D6): o resumo sai do **mesmo objeto de dados** que o corpo desenha,
  por uma função pura por bloco (`resumosDoPainel.ts`, molde de
  `components/financeiro/resumosDeBloco.ts`), nunca de consulta ou soma nova. Os três estados
  do `ResumoDeBloco` (`recolhivelEstado.ts:34-37`) valem igual: `carregando` → *"apurando…"*,
  `erro` → *"não consegui apurar agora"*, `pronto` → o texto.
- **O número-chave viaja**: o número-líder do corpo e o número do resumo compartilham um
  `layoutId` do `motion` dentro do `LayoutGroup` da página. Só a chave se move; os outros números
  do resumo chegam prontos (crítica da passada 2 da B2, `proposta-B2-notas.md:55-60`).

**Os onze resumos** (texto pronto; a chave em negrito é a que viaja; linha omitida quando a
parte é `null`, §6):

| Bloco | Resumo pronto | Sai de |
|---|---|---|
| `resultado_caixa` | **Saldo R$ X** · entradas R$ Y · saídas R$ Z · projetado R$ W | `totais_do_painel.mes` e `.projecao` |
| `caixa` | **Em contas R$ X** · projetado R$ Y · 1ª semana negativa DD/MM (ou "positivo nas 13 semanas") | `resumo_de_contas.posicao` e `.projecao` |
| `resultado` | **Resultado R$ X** · margem Y% · receita R$ · despesa R$ | `totais_do_painel.mes` (a mesma resposta do bloco 1) |
| `comercial` | **Em aberto R$ X** (N oportunidades) · ganhos no mês R$ Y · taxa Z% | `resumo_comercial` |
| `vendas` | **Aprovado R$ X** (N pedidos) · ticket R$ Y · comissões R$ Z | `resumo_de_vendas.mes` |
| `contratos` | **Recorrente R$ X/mês** · N vigentes · M a vencer em 90 dias | `resumo_de_contratos` |
| `faturamento` | **Faturado R$ X** · a faturar em {mês} R$ Y · H h a faturar hoje | `resumo_de_faturamento` |
| `suporte` | **P% no SLA** · N abertos · E estourados · R em risco | `resumo_de_suporte` |
| `orcamento` | **x de 4 centros dentro do teto** · realizado R$ de R$ orçado | `orcado_versus_realizado` |
| `consultor` | a própria frase do insight, numa linha | `useInsightProativo` |
| `lancamentos` | **último R$ X** (descrição) · N lançamentos no mês | a fita e `totais_do_painel.mes.quantidade` |

**A evolução do `Recolhivel`, sem quebrar Contas.** O componente ganha modo **controlado**
(props opcionais `recolhido` e `aoAlternar`) e a variante **animada** (prop `animado`). Sem
essas props ele se comporta **exatamente** como hoje, lendo o `localStorage`
(`useBlocosRecolhidos.ts:37-50`) — é assim que Contas continua. `recolhivel-contas.spec.ts`
roda sem alteração e é a prova. A divergência (Contas local, Painel no banco) é a dívida 312.

### 5.7 O fluxo de dados

```
                 ┌── totais_do_painel(espaco, competencia) ──► bloco 1 (hero, rio, projeção, acumulado)
                 │     └─ chama gasto_por_setor por dentro ─► bloco Resultado (receita, despesa, margem, por setor)
                 ├── orcado_versus_realizado(espaco, comp) ────► bloco Orçamento
                 ├── resumo_de_contas(espaco) ─────────────────► bloco Caixa   + faixa Hoje
 PainelPage ─────┼── resumo_comercial(espaco, comp) ───────────► bloco Comercial + faixa Hoje
 (useQuery /     ├── resumo_de_vendas(espaco, comp) ───────────► bloco Vendas  + faixa Hoje
  useQueries)    ├── resumo_de_contratos(espaco) ──────────────► bloco Contratos + faixa Hoje
                 ├── resumo_de_faturamento(espaco, comp) ──────► bloco Faturamento + faixa Hoje
                 ├── resumo_de_suporte(espaco, comp) ──────────► bloco Suporte + faixa Hoje
                 ├── useInsightProativo (como hoje) ───────────► bloco Consultor
                 ├── transacoes .order(criado_em desc).limit(40) ► bloco Últimos lançamentos
                 ├── preferencias_do_painel (tabela, RLS) ─────► ordem, escondidos, recolhidos, placar
                 └── registrar_placar_do_hoje(espaco, ...) ────► grava o placar do dia (união)
```

**Cada bloco lê uma resposta** (a leitura da D3 na revisão 2). O bloco Resultado lê receita,
despesa, resultado **e o gasto por setor** de `totais_do_painel` — **o mesmo número do hero, da
mesma resposta**, como o Mini-DRE faz hoje com a mesma lista (`MiniDre.tsx`). Na revisão 1 ele
fazia uma segunda chamada (`gasto_por_setor`); agora `totais_do_painel` chama
`gasto_por_setor` **por dentro** e devolve a parte `por_setor` (§6.2). Três ganhos de negócio:
o bloco nunca fica meio carregado (receita na tela e setores em erro), o resumo recolhido sai de
um objeto só (D6), e o hero e o Resultado não podem divergir entre duas respostas. A função
`gasto_por_setor` continua existindo como está (contrato da Escala 1), porque a
`HierarquiaPage` a usará (§12.1). Custo declarado: a parte `por_setor` é calculada sempre que o
cargo tem `ver_dre_analises`, **inclusive com o bloco Resultado escondido por preferência** —
é uma soma agrupada sobre o mesmo conjunto do mês, e a regra "bloco escondido não busca" da D3
é a do bloco **sem verbo** (`PainelPage.tsx:75-88`), que continua valendo.

---

## 6. Dados

**Regras que valem para todas as funções desta seção**, cada uma conferida no código:

- **Dinheiro em centavos inteiros** (`bigint`) no retorno, `round(valor * 100)`, como o resto do
  repositório. O cliente divide por 100 só para exibir.
- **Transferência não é receita nem despesa.** O filtro padrão das telas exclui as duas pernas
  de toda transferência (`lib/filtroTransacoes.ts:85`: `if (!filtro.incluirTransferencias) c =
  c.is('transferencia_id', null)`). Toda soma de `transacoes` aqui leva `transferencia_id is
  null`. ⚠️ **O desenho da Escala 1 não tinha essa perna** — a coluna nasceu na `0067`, depois
  dele (§14.2).
- **"Hoje" é o do fuso da empresa**, `public.hoje_no_espaco(p_espaco)`
  (`0064_suporte.sql:313-324`), o mesmo que `titulos_por_faixa` usa (`0071:947`). **Nunca
  `current_date`**: a sessão do PostgREST roda em UTC (dívida 244-C). Datas guardadas como
  `timestamptz` (`pedidos.aprovado_em`, `faturas.emitida_em`, `chamados.resolvido_em`) viram
  data por `(ts at time zone public.fuso_do_espaco(p_espaco))::date`, com a função interna
  nova que repete a expressão de `hoje_no_espaco` (paridade testada, §10.2).
- **O recorte é o da aba**: cada soma copia **literalmente** o predicado da policy de `select`
  da tabela (ou o corpo da RPC que a aba usa), citado por `arquivo:linha`. É o que garante que o
  Painel **nunca mostre o que a aba não mostra**, e que o número do Painel e o da lista batam
  para a mesma pessoa (teste de paridade por função, §10.2).
- **Parte que o cargo não alcança volta `null`, nunca zero.** O cliente omite a linha; um "R$
  0,00" ali seria o zero fabricado que o Painel proíbe (`PainelPage.tsx:81-83`).
- **Prova de que não passa pelo corte de 1.000 linhas:** toda função devolve **um único valor
  `jsonb`** — uma linha. O `max_rows` do PostgREST limita **linhas do resultado**, não o
  conteúdo de um `jsonb`. As listas embutidas (contas, 13 semanas, estágios, setores, centros,
  próximos vencimentos) são **limitadas por construção** e montadas **dentro** do SQL. As
  funções `setof` já existentes que os resumos reusam (`posicao_de_caixa`,
  `projecao_de_caixa`) são chamadas **dentro** do SQL, nunca pelo PostgREST. Um caso de volume
  no PGlite (1.500 títulos) prova que nenhuma soma tem `limit` escondido (§10.2), e uma
  varredura unit prova que nenhum arquivo do Painel importa hook de lista crua para somar
  (§10.1). ⚠️ **O número do Painel não tem teto, mas a fila de destino ainda tem** (a
  paginação é da Escala 1): o tratamento está na §8.9.

**As formas comuns a todas as funções** (a forma de cada uma está na seção do seu bloco; o
leitor puro do cliente, `lib/painel/leitores.ts`, recusa qualquer desvio, §8.1):

| Tipo | Forma no `jsonb` |
|---|---|
| dinheiro | chave terminada em `_cent`, **número inteiro** de centavos (`bigint` no SQL; cabe com folga nos 2⁵³ do JavaScript) |
| contagem | número inteiro (`integer`) |
| duração | chave terminada em `_minutos`, número inteiro |
| data | texto `AAAA-MM-DD` (`date` serializado pelo `jsonb`) |
| percentual | **nunca** vem do banco: o banco devolve as contagens, e a pura do cliente divide (margem, taxa de ganho, % no SLA) — uma regra de divisão por zero num lugar só |
| `Comparacao<M>` | `null` \| `{ de, ate, anterior_de, anterior_ate, atual: M, anterior: M }`, onde `M` tem **as mesmas chaves** das métricas comparadas daquele bloco (§6.1) |
| `ItemDoHoje` | `{ id: text, quantidade: integer, valor_cent: bigint \| null, referencia: date \| null }` — `referencia` é a data mais antiga do conjunto ("venceu há 12 dias"); **sempre dentro da chave `pendencias`**, um array na raiz do objeto, com **todos** os tipos do módulo ao alcance, inclusive com `quantidade = 0` (§5.4) |
| parte sem alcance | a chave existe e vale `null` (nunca some, nunca zero) |

### 6.0 O que faltava no banco, e onde passa a existir

O inventário (`inventario-codigo.md`, "Lacunas") listou o que não existia como agregação de
banco. Cada lacuna que a D4 pede vira backend novo **explícito** nesta fase; as que a D4 não
pede ficam fora.

| Lacuna do inventário | Passa a existir em | Situação |
|---|---|---|
| Painel somando lista crua (hero, rio, acumulado, projeção, gasto por setor, orçado) | `totais_do_painel`, `gasto_por_setor`, `orcado_versus_realizado` | nova (desenho da Escala 1) |
| Conciliação aberta na visão da empresa (hoje só por conta, `useConciliacoes(contaId)`) | `resumo_de_contas.pendencias` | nova |
| O Painel não usar as RPCs de Contas (`posicao_de_caixa`, `projecao_de_caixa`) | `resumo_de_contas` as chama por dentro | reuso |
| Funil por estágio agregado no banco | `resumo_comercial` | nova |
| "Pedido aguardando aprovação" (nem status, nem pura) | `resumo_de_vendas.pendencias`, pela régua de alçada da §6.6 | nova |
| "A vencer em N dias" e contagem "em análise" de contratos | `resumo_de_contratos` | nova |
| Cobranças a faturar e faturado no mês agregados | `resumo_de_faturamento` | nova |
| Contagem por estado de SLA | `resumo_de_suporte` | nova |
| Faturas emitidas não pagas; `periodos_a_fechar` da empresa inteira; detecções B2B do Consultor | — | **fora**: a D4 não os pede (o Consultor é a D11) |

### 6.0a O mês desliza, o hoje fica — quem segue o mês ativo

O mês ativo é global (D2), mas o Painel mostra **dois tipos de número**: os **do mês** (fluxos:
o que entrou, saiu, foi vendido, faturado, resolvido **naquele mês**) e os **de hoje**
(estoques e pendências: o que está em conta, em aberto, vigente, na fila **agora**). Trocar o
mês para agosto não pode fazer o saldo em conta "voltar a agosto" — o banco não guarda o saldo
de agosto (D27) e mostrar o de hoje com rótulo de agosto seria mentira.

| Bloco | Segue o mês ativo | É de hoje |
|---|---|---|
| Faixa Hoje | — | **tudo** |
| 1 Resultado e caixa do mês | saldo, entradas, saídas, acumulado (até o mês ativo), rio (6 meses até o ativo), projeção de fim do mês ativo | — |
| 2 Caixa | — | **tudo**: saldo por conta, projeção de 13 semanas, próximos vencimentos |
| 3 Resultado | tudo | — |
| 4 Comercial | ganhos no mês, taxa de ganho | funil por estágio, valor em aberto |
| 5 Vendas | tudo | — |
| 6 Contratos | — | **tudo**: vigentes, receita recorrente, a vencer em 90 dias |
| 7 Faturamento | faturado, a faturar em {mês} | horas a faturar; atrasadas de meses anteriores (contadas a partir do mês de hoje) |
| 8 Suporte | % dentro do SLA | abertos por situação de SLA, sem responsável |
| 9 Orçamento | tudo | — |
| 10 Consultor | — | o insight do dia |
| 11 Últimos lançamentos | a fita do mês ativo | — |

**Como a tela sinaliza:**

- Todo número ou bloco **de hoje** leva a marca `HOJE · 27/09` (mono, maiúscula espaçada, no
  vocabulário do `RotuloDeMicroprocesso`): no cabeçalho do bloco quando o bloco inteiro é de
  hoje (Caixa, Contratos, Consultor), na linha de razão quando só a linha é (Comercial,
  Faturamento, Suporte). A data vem do `useHojeDoEspaco` (`hooks/useExtrato.ts:72`).
- Com o mês ativo **diferente** do mês corrente, a marca ganha destaque de acento e o texto
  completo para leitor de tela: *"de hoje, 27/09 — não segue o mês de agosto"*.
- **Na troca de mês**, a frente do tempo (§8.3) **passa por cima** dos números de hoje sem
  mexer neles: eles não rolam, não piscam, não deslizam — **não mudaram**. Só o que é do mês
  anima. É o movimento que explica a regra sem texto.
- Nenhum número de hoje recebe linha de variação "vs mês anterior" (D27).

### 6.1 A comparação "vs mês anterior" — decidida: mesmo período

A orientação do brief é o mercado (**mesmo período do mês anterior**), e a B2 fez diferente
(mês anterior inteiro, `proposta-B2-notas.md:106`). **Fica o mesmo período** — confirmado pelo
dono em 27/09 (D20) —, e a regra é:

| Mês ativo | Período atual | Período de comparação | Rótulo na tela |
|---|---|---|---|
| **O mês de hoje** (dia `D`) | 1º dia até **hoje** | 1º dia do mês anterior até o **dia `D`** dele, limitado ao último dia (31/03 compara com 1–28/02 ou 1–29/02) | `▲ 3,1% · 1–26/09 vs 1–26/08` |
| **Mês passado** | mês inteiro | mês anterior inteiro | `▲ 3,1% vs ago` |
| **Mês futuro** (até 2 à frente) | — | — | sem linha de variação: não há o que comparar |

⚠️ **O número-líder do mês corrente continua sendo o mês inteiro** (inclui o que está datado até
o fim do mês, como o hero sempre foi — `resultado()` não filtra `efetivada`,
`lib/agregacao.ts:405-413`). Por isso a linha de variação **carrega o próprio recorte no
rótulo**: ela compara 1–26/09 com 1–26/08, não o mês cheio. Um rótulo só "vs ago" sob um número
de mês cheio seria uma comparação que ninguém apurou.

- **Quem calcula os valores:** a função, com o mesmo predicado, devolvendo `atual` e
  `anterior` e as quatro datas.
- **Quem calcula o percentual:** o cliente, com `variacao()` e `compararPeriodos()` que já
  existem (`lib/agregacao.ts:372-375`, `:396-402`): anterior zero → `—`; inversão de sinal vira
  texto (*"saiu do vermelho"*); o módulo do anterior no divisor.
- **Pontos percentuais** (margem, taxa de ganho, % no SLA) comparam em **p.p.**, não em %:
  `▲ 2,4 p.p.`.
- **Recebem linha de variação (fluxos do período):** saldo, entradas e saídas do mês; receita,
  despesa, resultado e margem; ganhos no mês e taxa de ganho; pedidos aprovados, valor, ticket
  médio e comissões; faturado no mês; % dentro do SLA.
- **Não recebem (estoques e números de hoje, §6.0a):** saldo em conta, receita recorrente,
  vigentes, a vencer, funil em aberto, chamados abertos, a faturar, horas a faturar, orçado ×
  realizado, acumulado do ano. Motivo em §3.2; D27; dívida 313.
- A função pura do cliente é `periodoDeComparacao(competencia, hoje)` e o SQL repete a mesma
  conta; um caso de paridade compara as duas (§10.2).

### 6.2 Bloco 1 — Resultado e caixa do mês (`totais_do_painel`)

**Assinatura:** `public.totais_do_painel(p_espaco uuid, p_competencia date) returns jsonb`.
Contrato herdado da Escala 1 (plano, T3, chaves exatas), com os acréscimos marcados 🆕.

```
{ competencia: date, hoje: date 🆕,
  mes:        { receita_cent, despesa_cent, saldo_cent, quantidade 🆕 },
  comparacao: Comparacao<{ receita_cent, despesa_cent, saldo_cent }> 🆕,
  ano:        null | { receita_cent, despesa_cent, saldo_cent },            -- exige ver_dre_analises 🆕
  serie:      null | [ { mes_ref: 'AAAA-MM', entradas_cent, saidas_cent } ] (6, em ordem),  -- exige ver_dre_analises 🆕
  por_setor:  null | { total_cent, linhas: [ { setor_id: uuid | null, total_cent } ] },   -- exige ver_dre_analises 🆕 (revisão 2)
  projecao:   null | { a_receber_cent, a_pagar_cent, saldo_projetado_cent } -- exige ver_contas 🆕 }
```

`por_setor` é **a resposta de `public.gasto_por_setor(p_espaco, ini_mes, fim_mes)`, chamada
por dentro e devolvida sem mudança** (contrato da Escala 1, §6.4). A guarda de
`ver_dre_analises` de `totais_do_painel` decide **antes** de chamar, porque `gasto_por_setor`
levanta `42501` sem o verbo, e aqui a falta do verbo é `null`, não erro.

| Número | Fórmula exata | No Painel atual | Verbo | Escopo |
|---|---|---|---|---|
| Saldo, entradas, saídas do mês | `Σ valor` por `tipo` sobre `transacoes` do espaço com `data between ini_mes and fim_mes` e `transferencia_id is null`, **sem** filtro de `efetivada` | `resultado()` sobre `transacoesDoMes` (`PainelPage.tsx:102-107`; `lib/agregacao.ts:405-413`) | nenhum (D5, confirmado: `PainelPage.tsx:170-222` não tem gate) | `transacoes_select`, `0032_motor_de_permissao.sql:285-296` (inalterada pela 0071): `espacos_meus()` e (escopo tudo ou setor meu ou (setor nulo e espaço sem setor) ou `criado_por = auth.uid()`) |
| Quantidade de lançamentos do mês | `count(*)` no mesmo conjunto | `transacoesDoMes.data.length` (`PainelPage.tsx:160`) | nenhum | idem |
| Comparação | §6.1, mesmas somas nos dois intervalos | — (novo) | nenhum | idem |
| Acumulado do ano | `Σ` por `tipo`, `data between 01/01 do ano and fim_mes`, `transferencia_id is null` | `AcumuladoDoAno` (`blocosDeTendencia.tsx:28-32`) | `ver_dre_analises` (`PainelPage.tsx:223`) | idem |
| Rio de 6 meses | seis meses terminando no ativo, `Σ` entradas e saídas por mês, meses vazios com zero | `serieMensal` (`lib/agregacao.ts:182-211`), janela `PainelPage.tsx:97-100` | `ver_dre_analises` (`PainelPage.tsx:237`) | idem |
| Projeção de fim de mês e 7º ponto do rio | `a_receber = Σ saldo_do_titulo(t.id)` dos `entrada` com `not efetivada`, `transferencia_id is null`, `data < ini_mes`; `a_pagar` idem para `saida`; `saldo_projetado = mes.saldo + a_receber − a_pagar`. O 7º ponto = último ponto real + `a_receber`/`a_pagar` | `projecaoFimDoMes` (`lib/agregacao.ts:301-326`) sobre `titulos_em_aberto` com `efetivada = false` e `transferencia_id is null` (`services/titulos.ts:49-60`); 7º ponto em `blocosDeTendencia.tsx:105-117` | `ver_contas` (`PainelPage.tsx:183`, `blocosDeTendencia.tsx:165`) | idem. **`saldo_do_titulo`, nunca `valor`** (`0067_contas.sql:135-148`): a Escala usava `valor`, desenho anterior à `0067` (§14.2) |
| Gasto por setor (bloco Resultado) | a de `gasto_por_setor`, §6.4 | `GastoPorSetor.tsx:99-107` sobre a mesma lista do mês | `ver_dre_analises` (`PainelPage.tsx:287`) | idem |

### 6.3 Bloco Caixa (`resumo_de_contas`, `ver_contas`)

**Assinatura:** `public.resumo_de_contas(p_espaco uuid) returns jsonb` — o bloco inteiro é
**de hoje** (§6.0a) e não recebe competência.

```
{ hoje: date,
  posicao:  { efetivado_cent, projetado_cent,
              contas: [ { conta_id: uuid, nome: text, tipo: text, efetivado_cent, projetado_cent,
                          entra_no_total: boolean } ] },              -- todas as não arquivadas, por nome
  projecao: { semanas: [ { inicio: date, entradas_cent, saidas_cent, saldo_cent } ] (13, em ordem),
              primeira_negativa: date | null },
  proximos: [ { transacao_id: uuid, tipo: 'entrada' | 'saida', descricao: text, data: date,
                saldo_cent } ] (até 5),
  conciliacoes_abertas: [ { conta_id: uuid, nome: text, data_referencia: date } ]
                        (uma por conta no máximo, da mais antiga para a mais nova),  -- revisão 3
  pendencias: [ ItemDoHoje ] }   -- contas.pagar_vencidos, receber_vencidos, cartao_vencida,
                                 --   pagar_7d, receber_7d, cartao_7d, conciliacao_aberta (§6.10)
```

`conciliacoes_abertas` existe para o **destino** do item de conciliação (§8.9): a tela de Contas
lê dali quais contas filtrar, da mesma resposta que deu a contagem — as duas nunca discordam.
É limitada pelo número de contas (no máximo uma aberta por conta, `uq_conciliacoes_aberta`,
`0068:121`).

| Número | Fórmula | Fonte | Escopo |
|---|---|---|---|
| Saldo por conta hoje (efetivado e projetado) | as linhas de `public.posicao_de_caixa(p_espaco)`, **chamada por dentro** | `0071_ver_por_modulo.sql:842-915` — a mesma que `ContasPage` usa (`usePosicaoDeCaixa`) | o da própria função (`contas_select` + `transacoes_select`, `0071:898-909`) |
| Total em contas | `Σ efetivado` e `Σ projetado` das linhas com `entra_no_total` | idem | idem |
| Projeção 13 semanas | as 13 linhas de `public.projecao_de_caixa(p_espaco, 13)`; `primeira_negativa` = menor `semana_inicio` com `saldo_acumulado < 0` | `0071:998-1223` — a mesma de `useProjecaoDeCaixa` (`hooks/useFinanceiro.ts:35-41`) | o da própria função |
| Próximos vencimentos | os 5 títulos pendentes (`not efetivada`, `transferencia_id is null`, `saldo_do_titulo > 0`) com `data >= hoje`, ordem `data, id` | substitui `AgendaDoPainel` (`blocosDeCaixa.tsx:68-82`), que listava a view inteira | `transacoes_select` (`0032:285-296`), literal como em `titulos_por_faixa` (`0071:960-964`) |

Reusar `posicao_de_caixa` e `projecao_de_caixa` **por dentro** garante que o bloco mostre **os
mesmos números** do bloco 1 e do bloco 6 da tela de Contas. O verbo é cobrado duas vezes (na
guarda do resumo e na das funções chamadas), sem efeito colateral.

### 6.4 Bloco Resultado (`ver_dre_analises`) — lê só `totais_do_painel`

O bloco **não tem chamada própria**: lê a mesma resposta do bloco 1 (§5.7, a leitura da D3).

| Número | Fonte | Fórmula |
|---|---|---|
| Receita, despesa, resultado | `totais_do_painel.mes` (§6.2) | a mesma do hero; o Mini-DRE atual já fazia assim (`MiniDre.tsx`, docblock) |
| Margem | pura no cliente, `margem(receita, resultado)` | `resultado / receita`; receita zero → `—` (`MiniDre.tsx`, `margem = receita > 0 ? ... : null`) |
| Comparação | `totais_do_painel.comparacao` | §6.1; margem em p.p. |
| Gasto por setor | `totais_do_painel.por_setor`, que é a resposta de `public.gasto_por_setor(p_espaco, ini_mes, fim_mes)` chamada por dentro | contrato da Escala 1 (`{ total_cent, linhas: [{ setor_id, total_cent }] }`): **só saídas** (`lib/agregacao.ts:261-272`, `if (t.tipo !== 'saida') continue`), balde `setor_id is null` = "Sem setor", ordem do maior para o menor, `transferencia_id is null`. Recorte `transacoes_select`. **Verbo `ver_dre_analises` cobrado dentro de `gasto_por_setor`** (🆕 em relação à Escala: a régua D1 da Hierarquia chega ao banco) — a função segue pública para a `HierarquiaPage` da Escala 1 (§12.1) |

### 6.5 Bloco Comercial (`resumo_comercial`, `ver_comercial`)

**Assinatura:** `public.resumo_comercial(p_espaco uuid, p_competencia date) returns jsonb`.

Confirmado no código: estágios `lead, qualificado, proposta, ganho, perdido`
(`0052_comercial.sql:53-54`); `valor_estimado`, `data_prevista`, `data_fechamento` em
`oportunidades` (`0052:114-132`); "aberta" = estágio diferente de `ganho` e `perdido`
(`lib/comercial.ts:49-51`).

```
{ hoje: date, competencia: date,
  funil:     [ { estagio: 'lead' | 'qualificado' | 'proposta', quantidade, valor_cent } ]
             (sempre os três, nesta ordem, inclusive com zero),                  -- de hoje
  em_aberto: { quantidade, valor_cent },                                         -- de hoje
  mes:       { ganhos_quantidade, ganhos_valor_cent, perdidos_quantidade },      -- do mês ativo
  comparacao: Comparacao<{ ganhos_quantidade, ganhos_valor_cent, perdidos_quantidade }>,
  pendencias: [ ItemDoHoje ] }   -- comercial.fechamento_vencido
```

`perdidos_quantidade` é o que a taxa de ganho precisa e que a revisão 1 não entregava (achado
da auditoria, §14.1).

| Número | Fórmula |
|---|---|
| Funil por estágio | para `lead`, `qualificado`, `proposta`: `count` e `Σ valor_estimado`, **com os estágios vazios presentes** (`agruparPorEstagio`, `lib/comercial.ts:65-76`: *"um funil sem nenhum qualificado é um FATO"*) |
| Valor em aberto | `count` e `Σ valor_estimado` das abertas (`totalDoFunil`, `lib/comercial.ts:82-94`) |
| Ganhos no mês | `count` e `Σ valor_estimado` com `estagio = 'ganho'` e `data_fechamento` no mês ativo → `mes.ganhos_quantidade`, `mes.ganhos_valor_cent` |
| Perdidas no mês | `count` com `estagio = 'perdido'` e `data_fechamento` no mês ativo → `mes.perdidos_quantidade` |
| Taxa de ganho | pura no cliente, `taxaDeGanho(ganhos_quantidade, perdidos_quantidade)` = `ganhos / (ganhos + perdidas)`; denominador zero → `—` |
| Comparação | ganhos (quantidade e valor) e taxa, nos dois períodos da §6.1 |

⚠️ **`data_fechamento` é preenchida pela tela, e o banco não a exige** (`0052:138-139`: *"O banco
NAO policia a combinacao"*). Ganho sem data **não entra** no mês — não se inventa a data. Um
caso de teste prova isso, e a ficha do Comercial já preenche a data ao marcar o desfecho.

**Escopo:** `oportunidades_select` (`0071:242-253`): `espacos_meus()`, verbo `ver_comercial`, e
(escopo tudo ou espaço sem setor ou `criado_por` ou `responsavel_id` = eu).

### 6.6 Bloco Vendas (`resumo_de_vendas`, `ver_vendas`)

**Assinatura:** `public.resumo_de_vendas(p_espaco uuid, p_competencia date) returns jsonb`.

Confirmado: `status_pedido` = `rascunho, aprovado, cancelado` (`0054_vendas.sql:107`);
`desconto_pct`, `aprovado_em`, `criado_por` em `pedidos` (`0054:140`, `:162`).

```
{ hoje: date, competencia: date,
  mes: { aprovados_quantidade, aprovados_valor_cent, comissoes_cent },          -- do mês ativo
  comparacao: Comparacao<{ aprovados_quantidade, aprovados_valor_cent, comissoes_cent }>,
  pendencias: [ ItemDoHoje ] }   -- vendas.desconto_a_aprovar
```

O ticket médio não vem do banco: é `aprovados_valor_cent / aprovados_quantidade` na pura do
cliente (a regra da divisão por zero num lugar só).

| Número | Fórmula |
|---|---|
| Pedidos aprovados no mês (quantidade e valor) | pedidos com `status = 'aprovado'` e `aprovado_em` (no fuso da empresa) no mês ativo; **valor = `Σ pedido_parcelas.valor`** — as parcelas nascem na aprovação com o total recalculado no servidor, e é a mesma base da comissão (`0055_vendas_fase2.sql:300-303`) |
| Ticket médio | puro no cliente: valor / quantidade; quantidade zero → `—` |
| Comissões do mês | `Σ pedido_comissoes.valor` com `cancelada_em is null`, dos pedidos aprovados no mês ativo. É a **comissão apurada** na aprovação (`5.6`), não a liberada pelo recebimento |
| Comparação | quantidade, valor, ticket e comissões, nos dois períodos da §6.1 |

**A régua de alçada de desconto — existe, e é esta.** Não há alçada percentual por cargo. O que
existe:

1. **Quem pode aprovar pedido com desconto** (`aprovar_pedido`, guarda 6,
   `0054_vendas.sql:550-556`): o dono, **ou** quem tem `aprovar_desconto`, **ou** o próprio
   autor **só se o desconto for zero**. Todo pedido com desconto maior que zero **precisa** de
   alguém com `aprovar_desconto`.
2. **O teto da política comercial** (`vendas_politica.desconto_teto_pct`,
   `0055_vendas_fase2.sql:114-131`): não bloqueia a aprovação; é gravado como
   `acima_da_politica` na comissão (`0055:323-327`).

Logo, **"pedido com desconto esperando aprovação" = `status = 'rascunho'`, `desconto_pct > 0`
e o autor NÃO pode aprová-lo sozinho** (D24): fica de fora o rascunho cujo `criado_por` é o
dono do espaço ou tem `aprovar_desconto` no cargo — esse não espera ninguém. A perna é o corpo
de `espacos_onde_posso` (`0032_motor_de_permissao.sql:95-110`) escrito para o **autor** em vez
de `auth.uid()`:

```sql
and not exists (
  select 1 from public.espaco_membros m
    left join public.cargos c on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.espaco_id = p.espaco_id
     and m.usuario_id = p.criado_por
     and m.ativo
     and ( m.papel = 'dono'::public.papel_espaco
           or 'aprovar_desconto'::public.permissao_cargo = any (c.permissoes) ) )
```

Autor desligado (`ativo = false`) ou apagado (`criado_por` nulo) **conta**: o pedido dele
espera outra pessoa. O valor em jogo é o total do rascunho pela mesma conta do servidor:
`Σ round(quantidade × valor_unitario × 100)` dos itens menos
`round(total × desconto_pct / 100)` (`0054:597-602`). ⚠️ Não existe estado "enviado para
aprovação": um rascunho com desconto que o vendedor ainda está montando também conta — a
dívida 314.

**Escopo:** pedidos pela `pedidos_select` (`0071:84-95`, verbo + quatro pernas);
`pedido_parcelas` delega a `pedidos` (`0071:97-100`); comissões pela `pedido_comissoes_select`
(`0071:113-120`: verbo + beneficiário = eu ou escopo tudo) — **a mesma de
`comissoes_do_espaco`** (`0071:1450`, `:1546-1548`).

### 6.7 Bloco Contratos (`resumo_de_contratos`, `ver_contratos`)

**Assinatura:** `public.resumo_de_contratos(p_espaco uuid) returns jsonb`.

Confirmado: `status_contrato` = `rascunho, em_analise, aprovado, vigente, encerrado, cancelado`
(`0057_contratos.sql:99-100`); `periodicidade` ∈ `unica, mensal, trimestral, semestral, anual`
(`0057:153`, `check`); `valor_periodo` é o valor **de cada cobrança**, e os aditivos de reajuste
o atualizam (`0058_contratos_fase2.sql:460`). A situação derivada é a de `situacaoDoContrato`
(`lib/contratos.ts:65-98`): só `vigente` tem derivados, nesta ordem — `a_iniciar` (começa no
futuro) → aviso de encerramento → `vencido` → `a_vencer` (`data_fim` dentro de `aviso_dias`) →
`vigente`.

```
{ hoje: date,                                             -- o bloco inteiro é de hoje (§6.0a)
  vigentes:    { quantidade, recorrente_cent },
  a_vencer_90: { quantidade, recorrente_cent,
                 contratos: [ { contrato_id: uuid, numero: integer | null, titulo: text,
                                data_fim: date, dias: integer } ] (até 10, por data_fim, id) },
  pendencias:  [ ItemDoHoje ] }   -- contratos.vencido, contratos.encerramento_vencido,
                                  --   contratos.aviso_vencimento, contratos.em_analise
```

| Número | Fórmula |
|---|---|
| Vigentes | `status = 'vigente'` e já iniciado (`vigente_desde is null or vigente_desde <= hoje`) — todas as situações de `vigente` menos `a_iniciar` |
| Receita recorrente mensal | `Σ mensalizar_valor(valor_periodo, periodicidade)` dos vigentes: `mensal` ×1, `trimestral` ÷3, `semestral` ÷6, `anual` ÷12, **`unica` = 0** (D26), arredondado em centavos por contrato antes de somar. A pura `mensalizar()` do cliente repete a regra e um caso compara as duas |
| A vencer em 90 dias (régua de 90 dias) | vigentes já iniciados com `data_fim between hoje and hoje + 90`: quantidade, receita recorrente deles e os até 10 mais próximos (`contrato_id, numero, titulo, data_fim, dias`) para a régua |

**Escopo:** `contratos_select` (`0071:126-137`): verbo `ver_contratos` + as quatro pernas.

### 6.8 Bloco Faturamento (`resumo_de_faturamento`, `ver_faturamento`)

**Assinatura:** `public.resumo_de_faturamento(p_espaco uuid, p_competencia date) returns jsonb`.

Confirmado: `faturas.status` ∈ `emitida, cancelada`, `emitida_em timestamptz`, `total`
(`0060_faturamento.sql:102-145`); cobranças em `contrato_cobrancas` com `competencia`,
`vencimento`, `valor`, `cancelada_em`, `faturada_em` (`0058:135-174`); a lista de faturáveis da
aba filtra `cancelada_em is null`, `faturada_em is null` e `vencimento` no período
(`services/faturamento.ts:252-272`), com o período padrão = mês corrente
(`FaturamentoPage.tsx:72-77`); `faturas.total` é **materializado e conferido** contra a soma
dos itens na emissão (`0060:1200-1206`: `sum(fi.valor) <> v_total` → `55000`); o setor mora
**no item**, não na fatura (`0060:105-107`).

```
{ hoje: date, competencia: date,
  mes: { faturado_cent, faturas_quantidade },                                  -- do mês ativo
  comparacao: Comparacao<{ faturado_cent, faturas_quantidade }>,
  a_faturar: null | {                                          -- exige também ver_contratos
      mes:        { quantidade, valor_cent },                  -- vencimento no mês ativo (o bloco)
      anteriores: { quantidade, valor_cent },                  -- vencimento antes do 1º dia do mês de
                                                               --   hoje (atrasadas de meses anteriores)
      ate_fim_do_mes_corrente: { quantidade, valor_cent, mais_antigo: date | null } },  -- o Hoje
  horas: null | { avulsos_minutos, excedente_minutos, valor_cent: bigint | null },     -- exige faturar
  pendencias: [ ItemDoHoje ] }   -- faturamento.cobrancas_a_faturar (só se a_faturar ≠ null),
                                 --   faturamento.horas_a_faturar (só se horas ≠ null)
```

| Número | Fórmula | Gate extra |
|---|---|---|
| Faturado no mês | 🔴 **`Σ fatura_itens.valor` dos itens que o membro alcança**, das faturas com `status = 'emitida'` e `emitida_em` (fuso da empresa) no mês ativo; `faturas_quantidade` = faturas distintas com pelo menos um item alcançado. O recorte é o de **`fatura_itens_select`** (`0071:292-303`): verbo + (escopo tudo, ou **item** do meu setor, ou item sem setor em empresa sem setor, ou fatura que eu emiti — `fatura_emitida_por_mim`, `0060:631-642`). **Nunca `Σ faturas.total`**: a `faturas_select` (`0071:266-284`) deixa passar a fatura **inteira** quando **qualquer** item é do meu setor, e o total dela carrega os itens de outros setores — um membro de escopo `setor` veria faturamento que não é dele (achado da auditoria, §14.1). Para o dono e o escopo `tudo`, a soma dos itens **é** a soma dos totais (a conferência da emissão garante). **Bruto emitido**: nota de crédito (`10.5`) não abate aqui (D31) | — |
| A faturar em {mês ativo} (o bloco) | `count` e `Σ valor` das cobranças não canceladas e não faturadas com `vencimento` no mês ativo → `a_faturar.mes`. É o recorte padrão da aba | 🔴 **exige também `ver_contratos`**: `contrato_cobrancas_select` **delega a `contratos`** (`0071:157-164`), e a nota de domínio da Hierarquia diz que *"quem FATURA precisa de `ver_contratos`"*. Sem ele, a aba mostra a lista vazia; o Painel devolve **`null`** e omite a linha, nunca "R$ 0,00" |
| Atrasadas de meses anteriores | idem com `vencimento < 1º dia do mês de hoje` → `a_faturar.anteriores`. O bloco mostra a linha *"(c) ATRASADAS DE MESES ANTERIORES ······ N · R$ X"* quando `quantidade > 0` **e o mês ativo é o mês corrente** (em outro mês ela se sobreporia ao "a faturar em {mês}" daquele mês); o dado vem sempre, a linha é que se esconde | idem |
| A faturar até o fim do mês corrente (a faixa) | idem com `vencimento <= último dia do mês de hoje` → `a_faturar.ate_fim_do_mes_corrente` — **é o item do Hoje** (§6.10), e o rótulo diz o recorte (§5.4) | idem |
| Horas a faturar (de hoje) | `avulsos_minutos` = `Σ minutos` dos apontamentos avulsos faturáveis ainda não fechados nem faturados; `excedente_minutos` = `round(Σ excedente_horas × 60)` dos fechamentos `fechado` com `valor_excedente > 0` ainda não faturados; `valor_cent` = `round(avulsos_minutos × valor_hora_avulsa × 100 / 60)` + `Σ round(valor_excedente × 100)` — **os mesmos conjuntos e as mesmas pernas de escopo de `horas_a_faturar`** (`0071:1392-1429`) | 🔴 **exige `faturar` no alcance**, como `horas_a_faturar` exige (`0071:1389-1391`). É a regra "o Painel não mostra o que a aba não mostra": a aba lê horas por essa RPC. Sem o verbo → `null`. `valor_hora_avulsa` nulo e minutos avulsos > 0 → `valor_cent` **`null`** (D17: não se inventa R$ 180/h, §14.2) |
| Comparação | faturado, nos dois períodos da §6.1 | — |

**Escopo:** faturado pelo recorte de **`fatura_itens_select`** (acima); cobranças pela delegação a
`contratos_select`; horas pelas pernas de `horas_a_faturar`. **Paridade com a tela:** a soma do
Painel bate com a soma dos itens que `listarFaturasDoPeriodo` devolve para o mesmo membro
(`services/faturamento.ts:171-199`, que lê `fatura_itens` sob a RLS) — não com a soma dos
`fatura.total` que cada linha da aba exibe (`FaturamentoPage.tsx:526`), porque aquele total é
o do documento inteiro. A diferença só existe para escopo `setor`/`proprios` e é o conserto.

### 6.9 Bloco Suporte (`resumo_de_suporte`, `ver_suporte`)

**Assinatura:** `public.resumo_de_suporte(p_espaco uuid, p_competencia date) returns jsonb`.

Confirmado: `estado_de_sla(inicio, vence, cumprido, pausado, agora)` devolve `cumprido`,
`cumprido_com_atraso`, `pausado`, `estourado`, `em_risco` (≤ 20% da janela) ou `no_prazo`
(`0064_suporte.sql:775-791`); a view aplica à resolução com `pausado = (status =
'aguardando_cliente')` (`0064:1805-1807`); "aberto" na fila = `status_efetivo` ∈ `novo,
em_atendimento, aguardando_cliente` (`SuportePage.tsx:24`); o `status_efetivo` promove
`resolvido` a `encerrado` depois do prazo (`0064:758-771`); a fila filtra SLA por
`sla_resolucao` (`services/suporte.ts:144`).

```
{ hoje: date, competencia: date,
  abertos: { total, no_prazo, em_risco, estourado, pausado, sem_responsavel },   -- de hoje
  mes:     { resolvidos_cumprido, resolvidos_com_atraso },                        -- do mês ativo
  comparacao: Comparacao<{ resolvidos_cumprido, resolvidos_com_atraso }>,
  pendencias: [ ItemDoHoje ] }   -- suporte.sla_estourado, sla_em_risco, sem_responsavel
```

`abertos.total = no_prazo + em_risco + estourado + pausado` (um caso de teste prova que os quatro
segmentos fecham o total); `sem_responsavel` é um recorte **dentro** do total, não um quinto
segmento.

| Número | Fórmula |
|---|---|
| Abertos por situação de SLA | abertos (como a fila) agrupados por `estado_de_sla(criado_em, resolucao_vence_em, resolvido_em, status = 'aguardando_cliente', now())` — **a expressão da view, literal**: `no_prazo`, `em_risco`, `estourado`, e `pausado` (aguardando o cliente; o quarto segmento, neutro — D25) |
| Sem responsável | abertos com `responsavel_id is null` |
| % dentro do SLA no mês | entre os chamados com `resolvido_em` (fuso da empresa) no mês ativo e status diferente de `cancelado`, contados em `mes.resolvidos_cumprido` e `mes.resolvidos_com_atraso` pelo `estado_de_sla` da resolução; o percentual é a pura `percentualNoSla(cumprido, com_atraso)` do cliente; nenhum resolvido → `—` |
| Comparação | %, nos dois períodos da §6.1, em p.p. |

⚠️ **O SLA de primeira resposta não entra** no bloco nem no Hoje: a fila da aba filtra só pela
resolução (`services/suporte.ts:144`), e o destino do Hoje tem de mostrar a mesma lista. Dívida
315.

**Escopo:** `chamados_select` (`0071:347-356`): verbo `ver_suporte` e (escopo tudo ou setor meu
ou responsável = eu ou `criado_por` = eu). `chamados.setor_id` é `not null` (`0071:343-345`):
sem perna de nulo estrutural.

### 6.10 A faixa Hoje — os dezoito itens

Forma de cada item: `ItemDoHoje` (§6, formas comuns). Trilha, rótulo e destino são do cliente
(§5.4, §8.9) — o banco devolve fatos, não apresentação. Os tipos aparecem aqui na ordem da
régua (Atrasado, Em risco, Na fila), que é a ordem de exibição dentro de cada trilha.

| `id` | Fonte | Quantidade — fórmula exata | Valor em jogo | Verbo | Escopo |
|---|---|---|---|---|---|
| `contas.pagar_vencidos` | `resumo_de_contas` | `transacoes` com `tipo = 'saida'`, `not efetivada`, `transferencia_id is null`, `saldo_do_titulo(id) > 0`, `data - hoje < 0` | `Σ saldo` | `ver_contas` | `transacoes_select` literal (`0071:960-964`) |
| `contas.receber_vencidos` | idem | idem com `tipo = 'entrada'` | `Σ saldo` | idem | idem |
| `contas.cartao_vencida` | idem | **cartões**, não faturas (revisão 3): contas `tipo = 'cartao'` e `not arquivada` cuja **fatura a pagar** — a mais antiga com `paga_em is null`, a regra única de `faturaAPagar` (`faturasDoCartao.ts:14-20`), `order by vencimento` — tem **`total > 0`** e `vencimento < hoje` (`0068_contas_fase2.sql:516-546`). É exatamente o que o bloco do cartão desenha: um cartão por linha, com a fatura que essa função escolhe, e só os ativos (`CartaoDeCredito.tsx:58`); contar faturas faria o item dizer 2 onde a fila mostra 1 — a divergência que a revisão da fase 1 já tinha achado nesta mesma tela (`faturasDoCartao.ts:7-12`) | `Σ total` da fatura a pagar de cada cartão contado | idem | `fatura_de_cartao_select` delega a `contas` (`0068:579-586`) → `contas_select` (`0071:420-425`) |
| `suporte.sla_estourado` | `resumo_de_suporte` | abertos com `sla_resolucao = 'estourado'` (§6.9) | — | `ver_suporte` | `chamados_select` |
| `comercial.fechamento_vencido` | `resumo_comercial` | abertas com `data_prevista < hoje` | `Σ valor_estimado` | `ver_comercial` | `oportunidades_select` |
| `contratos.vencido` (D23) | `resumo_de_contratos` | a situação **`vencido`** de `situacaoDoContrato`, literal: `status = 'vigente'`, já iniciado, `aviso_encerramento_em is null`, `data_fim is not null` e `data_fim < hoje` | receita recorrente deles, "/mês" | `ver_contratos` | `contratos_select` |
| `contratos.encerramento_vencido` (D23) | idem | a situação **`encerramento_vencido`**: `status = 'vigente'`, já iniciado, `aviso_encerramento_em is not null` e `aviso_encerramento_em < hoje` (o contrato avisado que ninguém efetivou — *"encerramento vencido — efetive"*, `ContratosPage.tsx`, docblock) | receita recorrente deles, "/mês" | idem | idem |
| `contas.pagar_7d` | `resumo_de_contas` | como `pagar_vencidos`, com `0 <= data - hoje <= 7` | `Σ saldo` | `ver_contas` | idem Contas |
| `contas.receber_7d` | idem | idem com `entrada` | `Σ saldo` | idem | idem |
| `contas.cartao_7d` | idem | **cartões** como em `cartao_vencida`, com a fatura a pagar de **`total > 0`** e `0 <= vencimento - hoje <= 7` | `Σ total` da fatura a pagar de cada cartão contado | idem | idem |
| `suporte.sla_em_risco` | `resumo_de_suporte` | abertos com `sla_resolucao = 'em_risco'` | — | `ver_suporte` | idem |
| `suporte.sem_responsavel` | idem | abertos com `responsavel_id is null` | — | idem | idem |
| `contratos.aviso_vencimento` | `resumo_de_contratos` | a situação **`a_vencer`** de `situacaoDoContrato`, literal: `status = 'vigente'`, já iniciado, `aviso_encerramento_em is null`, `data_fim is not null`, `data_fim >= hoje` e `data_fim - hoje <= aviso_dias` | receita recorrente deles, "/mês" | `ver_contratos` | `contratos_select` |
| `vendas.desconto_a_aprovar` | `resumo_de_vendas` | `status = 'rascunho'`, `desconto_pct > 0` e o autor sem alçada (§6.6, D24) | `Σ` total do rascunho | `ver_vendas` | `pedidos_select` |
| `contratos.em_analise` | `resumo_de_contratos` | `status = 'em_analise'` | — (só contagem: um contrato de cobrança única mostraria "R$ 0/mês") | `ver_contratos` | `contratos_select` |
| `faturamento.cobrancas_a_faturar` | `resumo_de_faturamento` | `a_faturar.ate_fim_do_mes_corrente`: cobranças não canceladas e não faturadas com `vencimento <= último dia do mês de hoje` (inclui as atrasadas de meses anteriores). **Rótulo:** *"N cobranças a faturar até 30/09"*, com *"(inclui M de meses anteriores)"* quando `a_faturar.anteriores.quantidade > 0` — o recorte é diferente do "a faturar em {mês}" do bloco, e o rótulo diz qual é (§5.4) | `Σ valor` | `ver_faturamento` **+ `ver_contratos`** (§6.8) | delegação a `contratos_select` |
| `faturamento.horas_a_faturar` | idem | horas a faturar (§6.8), `quantidade` = `ceil((avulsos_minutos + excedente_minutos) / 60)` (hora inteira arredondada para cima: 20 minutos pendentes são uma pendência, não zero) | `horas.valor_cent` ou `null` | `ver_faturamento` **+ `faturar`** (§6.8) | pernas de `horas_a_faturar` |
| `contas.conciliacao_aberta` | `resumo_de_contas` | `conciliacoes` com `fechada_em is null` (no máximo uma por conta, `uq_conciliacoes_aberta`, `0068:121`) | — | `ver_contas` | `conciliacoes_select` delega a `contas` (`0068:138-145`) |

⚠️ **"Vencendo em 7 dias" não é uma faixa do aging.** As cinco faixas de Contas são as do código
— `a_vencer` (> 5 dias), `vence_em_5` (0 a 5), `vencido_30`, `vencido_60`, `vencido_60_mais`
(`lib/aging.ts:37-52`, `0071:969-973`) — e **nenhuma muda** (o aviso da §4.1 da Escala 1).
**"Vencidos" é exatamente a soma das três faixas `vencido_*`** (dias < 0), e um caso de paridade
compara com `titulos_por_faixa`. **A janela de 7 dias é do Hoje**, decidida pelo dono na D4 e
confirmada na D22, com a mesma forma da faixa de 5 (`0 <= dias <= 7`, hoje incluído). Para o
destino, Contas ganha o filtro "próximos 7 dias" na lista de títulos (§8.9); as faixas de aging
não mudam.

⚠️ **Fatura de cartão com total zero não é pendência.** `fatura_de_cartao.total` nasce com
`default 0` (`0068_contas_fase2.sql:531`), e o total é recalculado pelo saldo das compras
(`0069_contas_travas.sql:783`, comentário de `gerar_fatura_de_cartao`): uma fatura cujas
compras já foram todas baixadas, ou um ciclo sem compra, fica com `total = 0` e `paga_em`
nulo. Contá-la faria o Hoje dizer *"1 fatura de cartão vencida — R$ 0,00"*, pedindo ação sobre
nada. **Os dois itens de cartão exigem que a fatura a pagar do cartão tenha `total > 0`**, e um
caso de teste prova (fatura zerada fora, âncora: fatura de R$ 0,01 dentro). Como a fatura a
pagar é a mais antiga não paga (`faturaAPagar`), um cartão cuja fatura mais antiga está zerada
não conta, mesmo com outra fatura depois — é o que a tela mostra para ele, e o item não promete
o que a fila não exibe.

⚠️ **"Conciliação aberta" é a conciliação aberta, não linhas de extrato.** A B2 mostrava *"17
lançamentos a conciliar"* (`proposta-B2.html:2640`), mas o extrato é lido no navegador e **não
existe tabela de linhas de extrato** no banco (`0067`–`0069` criam só `titulo_baixas`,
`conciliacoes`, `fatura_de_cartao` e `fornecedores`). Contar linhas exigiria inventar um dado
que ninguém guardou. O item conta **contas com conciliação aberta**.

### 6.11 Orçamento e as duas fontes que não são resumo

**Orçamento** (`ver_orcamento`): `public.orcado_versus_realizado(p_espaco, p_competencia)`, o
contrato da Escala 1 (`{ orcado_cent, realizado_cent, meta_cent, alcancado_cent, centros: [...]
}`), com três ajustes: verbo `ver_orcamento` cobrado na função (a `orcamentos_select` passou a
exigi-lo, `0071:374-384`), `transferencia_id is null` no realizado, e o predicado da categoria
(`categorias_select`, primeira perna `setor_id is null` incondicional). O bloco mostra os **4
maiores centros por orçado**, escolhidos no cliente sobre a lista `centros` (limitada pelo
número de setores, dentro do `jsonb`), e o número-chave "**x de 4** centros dentro do teto"
(realizado ≤ orçado).

**Consultor** (`usar_consultor`): `useInsightProativo`, **como hoje** (`BlocoDoConsultor.tsx`).
Nenhuma mudança de fonte (D11). Ele monta cinco consultas no cliente e usa `{ limite: 500 }` em
transações (`useInsightProativo.ts:66`, medido pela Escala 1, D1) — é a dívida 264, não desta
fase.

**Últimos lançamentos** (`ver_dre_analises`): consulta própria e limitada, nova
`listarUltimosLancamentos(espacoId, de, ate, 40)` em `services/transacoes.ts`:
`.eq('espaco_id').gte('data', de).lte('data', ate).is('transferencia_id', null)
.order('criado_em', desc).order('id', desc).limit(40)`. **40 é menor que 1.000**, então o
teto do PostgREST não corta nada. Hoje a fita recorta a lista do mês no navegador
(`lib/fitaCaixa.ts:35-47`), e com mais de 1.000 lançamentos no mês ela mostraria os 40 mais
recentes **das primeiras 1.000 por data** — os errados.

---

## 7. Migrations

Toda migration desta fase: **ASCII puro** (acento em constante `U&'...'` dentro de `declare`;
`raise exception U&'...'` não compila, `42601`), uma transação, `set search_path = ''` em toda
função `security definer`, tudo qualificado com `public.`/`pg_catalog.`, e o **marcador**
da migration (`-- 0072 ` ou `-- 0073 `, um espaço) na primeira linha do corpo de toda função
nova, que as asserções cobram (molde da `0071`, cabeçalho `:42-44`).

### 7.1 `0072_preferencias_do_painel.sql` — a tabela e a gravação do placar

```sql
create table public.preferencias_do_painel (
  usuario_id    uuid        not null default auth.uid()
                  references auth.users (id) on delete cascade,
  espaco_id     uuid        not null references public.espacos (id) on delete cascade,
  versao        smallint    not null default 1 check (versao = 1),
  ordem         text[]      not null default '{}',
  escondidos    text[]      not null default '{}',
  recolhidos    text[]      not null default '{}',
  placar_do_dia jsonb,                                   -- D21; nulo = nenhum placar ainda
  atualizado_em timestamptz not null default now(),
  primary key (usuario_id, espaco_id),
  constraint preferencias_do_painel_ordem_forma
    check (cardinality(ordem) <= 40 and public.ids_de_bloco_validos(ordem)),
  constraint preferencias_do_painel_escondidos_forma
    check (cardinality(escondidos) <= 40 and public.ids_de_bloco_validos(escondidos)),
  constraint preferencias_do_painel_recolhidos_forma
    check (cardinality(recolhidos) <= 40 and public.ids_de_bloco_validos(recolhidos)),
  constraint preferencias_do_painel_placar_forma
    check (placar_do_dia is null
           or (jsonb_typeof(placar_do_dia) = 'object'
               and pg_column_size(placar_do_dia) <= 4096))
);
```

- **`ids_de_bloco_validos(text[]) returns boolean`**, `immutable`, `language sql`,
  `security invoker`, `set search_path = ''`, criada **antes** da tabela (o `check` a
  referencia): `array_position(p, null) is null and coalesce(bool_and(x ~
  '^[a-z][a-z_]{0,39}$'), true)` sobre `unnest(p)`. A perna do nulo é **explícita**:
  `bool_and` ignora nulo, e sem ela um `{null}` passaria. **Não** conhece a lista de blocos: o
  registro vive no cliente, que descarta id desconhecido (§5.5). O banco garante **forma**, não
  semântica — um id novo numa versão futura não exige migration.
- 🔴 **`ids_de_bloco_validos` tem `execute` para `authenticated` — MEDIDO, não suposto.** A
  revisão 1 mandava revogar tudo e não dar grant, e **todo salvar de preferência cairia em
  `42501`**: função chamada num `check` roda com o privilégio **de quem faz o `insert`/`update`**.
  Medido em 27/09 no PGlite do app (PostgreSQL 18.3, `@electric-sql/pglite` 0.5.4), com papel
  sem `execute` na função e com `insert`/`update` na tabela:

  | Caso | Resultado |
  |---|---|
  | função `invoker`, sem grant ao papel — `insert` válido | **`42501` permission denied for function** |
  | função `security definer`, sem grant ao papel — `insert` válido | **`42501`** (o `definer` muda o papel **dentro** da função, não a checagem de `execute` para chamá-la) |
  | função `invoker` **com** `grant execute` ao papel — `insert` válido | OK (âncora positiva) |
  | idem — `insert` inválido (`{Caixa}`) | `23514` (o `check` continua barrando) |
  | função `invoker`, sem grant — `update` válido | **`42501`** |
  | função de **gatilho** sem `execute` para o papel — `update` que dispara o gatilho | **OK**, e o carimbo muda: `execute` de função de gatilho **não** é cobrado de quem dispara |

  A checagem de `execute` na inicialização da expressão é comportamento antigo do executor do
  PostgreSQL, não novidade do 18 — o repositório já dependia dela: o comentário de
  `fatura_emitida_por_mim` diz *"Precisa de EXECUTE para authenticated: a policy roda COMO O
  USUARIO"* (`0060_faturamento.sql:645`). Mesmo assim, como a produção é 17.6, a asserção da
  migration **mede no banco real** (`has_function_privilege('authenticated', ..., 'execute') =
  true`) e o passo 5 da §7.3 grava uma preferência pela conta QA. Sonda descartável em
  `scratchpad/painel/sonda-check/` (fora do repositório).
  **Desenho:** `revoke all ... from public, anon, authenticated` e **então** `grant execute ...
  to authenticated`. A função não expõe dado nenhum — valida o formato de um array de texto.
  (A alternativa — pôr a expressão inteira dentro do `check`, sem função — foi medida e
  descartada: com `array_to_string` + regex, um elemento `"a,b"` passa como se fossem dois ids.)
- **Gatilho de carimbo** `tg_preferencias_do_painel_carimbo` (`before update`, `security
  invoker`): `new.atualizado_em := now()`. Próprio, porque o `set_atualizado_em` do projeto
  roda por lista fixa de tabelas (`0052_comercial.sql:60-63`) e coluna sem gatilho mente. Ela
  **não** precisa de `execute` para `authenticated` (medido, tabela acima).
- **RPC `registrar_placar_do_hoje(p_espaco uuid, p_vistas text[], p_zeradas text[]) returns
  jsonb`** (D21), `volatile security definer`, `set search_path = ''`, marcador `-- 0072 `.
  **Por que `definer`:** o dia do placar é o `hoje` do fuso da empresa, e `hoje_no_espaco` é
  revogada de `authenticated` (`0064_suporte.sql:4912`); o dia **não** pode vir do cliente, ou
  dois aparelhos em fusos diferentes gravariam dias diferentes. **Por que RPC e não `update`
  direto:** a gravação é uma **união** (o que chega + o que já está gravado), feita numa
  instrução só (`insert ... on conflict (usuario_id, espaco_id) do update`) — um `update` do
  cliente com o que ele tem em cache apagaria o que outro aparelho gravou no meio. Guardas, na
  ordem: `p_espaco`, `p_vistas` ou `p_zeradas` nulos → `22023` (lista vazia é dado: "nada
  novo"); não membro → `42501` (`coalesce(p_espaco in (select espacos_meus()), false)`); algum
  id fora de `^[a-z]+\.[a-z0-9_]+$` ou mais de 32 ids → `22023`. Grava **só** a linha de
  `auth.uid()` (a chave vem de `auth.uid()`, nunca de parâmetro). A regra: `v_dia :=
  hoje_no_espaco(p_espaco)`; se o `dia` gravado é outro (ou não há placar), começa do zero;
  `vistas := vistas ∪ p_vistas ∪ p_zeradas`; `zeradas := (zeradas ∪ p_zeradas) ∩ vistas`;
  devolve `{ dia, vistas, zeradas }`. A forma do placar é `{ dia: date, vistas: text[],
  zeradas: text[] }`. Grants: `revoke all ... from public, anon, authenticated` e `grant
  execute ... to authenticated`.
- **RLS**: `enable row level security`; quatro policies `to authenticated`, todas com o mesmo
  predicado, **só a própria linha**:

  ```sql
  usuario_id = (select auth.uid())
  and espaco_id in (select public.espacos_meus())
  ```

  `using` em `select`/`update`/`delete`; `with check` em `insert` e `update` (escrito, mesmo
  sabendo que o `using` valeria — blindagem, `CLAUDE.md`). Consequências que os testes provam:
  ler ou apagar a linha de outra pessoa → **zero linhas e sucesso** (RLS filtra); inserir com
  `usuario_id` de outra pessoa ou espaço de que não sou membro → **`42501`** (`with check`).
- **Grants**: tabela nova já nasce com DML para `authenticated` e nada para `anon` pelos
  privilégios padrão da `0016` (`0016_fase19_fk_composta_deny_default.sql:93-96`). O arquivo
  **repete o estado por doutrina**, grant fino depois do martelo: `revoke all on
  public.preferencias_do_painel from public, anon;` e `grant select, insert, update, delete ...
  to authenticated;`. Funções: **todas** começam por `revoke all ... from public, anon,
  authenticated` (a lição da `0071`/F2: sem `authenticated` no revoke, o grant do martelo
  sobrevive); depois, `grant execute ... to authenticated` **só** em `ids_de_bloco_validos`
  (o `check` precisa, medido acima) e `registrar_placar_do_hoje` (é chamada pelo app). A do
  gatilho fica sem grant.
- **Índice**: a chave primária `(usuario_id, espaco_id)` é o único acesso.
- **Asserções (bloco M, último executável)**: a tabela existe com `relrowsecurity`; existem as
  quatro policies pelo nome, e cada `qual`/`with_check` contém `auth.uid()`; `anon` sem nenhum
  privilégio (`has_table_privilege`); os quatro checks existem; `ids_de_bloco_validos` e
  `registrar_placar_do_hoje` **com** `execute` para `authenticated` e **sem** para `anon`; a
  função do gatilho sem `execute` para `anon` e `authenticated`; `registrar_placar_do_hoje` é
  `prosecdef`, com `search_path=""` e o marcador `-- 0072 `.
- **Rollback `rollback/0072_down.sql`**: `drop function` da RPC, `drop table
  public.preferencias_do_painel` (leva policies e gatilho), `drop function` da do gatilho e de
  `ids_de_bloco_validos` (por último: o `check` depende dela). Provado sobe-desce-sobe no PGlite.

### 7.2 `0073_agregacoes_do_painel.sql` — as nove funções

#### 7.2.1 `security definer`, e por quê

As nove são **`stable security definer`**, `returns jsonb`. `invoker` foi considerado — ele
herdaria a RLS e eliminaria a cópia de predicado — e foi descartado por três fatos do código:

1. **Elas precisam de funções que `authenticated` não pode chamar.** `hoje_no_espaco` está
   revogada de `authenticated` (`0064_suporte.sql:4912`), e o "hoje" do fuso da empresa é a
   base de vencido, 7 dias, aviso de contrato e SLA. `estado_de_sla` e as auxiliares novas
   também não têm grant para uso direto.
2. **Elas reusam RPCs `definer` que a aba já usa** (`posicao_de_caixa`, `projecao_de_caixa`) e
   repetem o portão de outra (`horas_a_faturar`, que exige `faturar`). Com `invoker`, a RLS de
   `contrato_fechamentos_horas` (que delega a `contratos`) daria número **diferente** do da aba
   para quem fatura sem `ver_contratos` — o contrário do que se quer.
3. **É o desenho auditado da Escala 1** (§4 e §7.1 dela), que o dono mandou reaproveitar (D10).

O risco do `definer` — o predicado copiado divergir da policy e **vazar** linha de outro setor —
é o **R1** (§11), e tem rede própria: um caso de **paridade** por número (o mesmo ator, a soma
da função = a soma da lista lida com `comoUsuario` sob a RLS) e um caso de **escopo** (setor vê
MENOS que o dono quando há linha de outro setor, IGUAL quando não há).

#### 7.2.2 As guardas, na ordem (doutrina do nulo)

Toda função, nesta ordem, cada `if` com a perna nula **explícita e primeiro**:

```sql
-- 0073 -- <o que a funcao devolve>
if p_espaco is null then
  raise exception '%', c_sem_espaco using errcode = '22023';
end if;
if p_competencia is null then                       -- so nas que recebem competencia
  raise exception '%', c_sem_competencia using errcode = '22023';
end if;
if extract(day from p_competencia) <> 1 then        -- competencia e o 1o dia do mes
  raise exception '%', c_competencia_dia_1 using errcode = '22023';
end if;
if not coalesce(p_espaco in (select public.espacos_meus()), false) then
  raise exception '%', c_sem_vinculo using errcode = '42501';
end if;
if not coalesce(p_espaco in (select public.espacos_onde_posso('<ver>'::public.permissao_cargo)), false) then
  raise exception '%', c_sem_ver using errcode = '42501';   -- nao existe em totais_do_painel
end if;
v_hoje := public.hoje_no_espaco(p_espaco);
```

- A mensagem do `42501` de verbo **nomeia o verbo**, como as da `0071` (`0071:780-783`: é o
  único jeito de um teste distinguir este `42501` de outro).
- ⚠️ **Espaço alheio levanta `42501`, não devolve zero** — divergência consciente da Escala 1
  (D15 dela), que devolvia zero para não confirmar a existência do espaço. Desde a `0071`, toda
  RPC de leitura por verbo levanta `42501` para quem não é membro (a guarda de
  `espacos_onde_posso` já não inclui o espaço alheio), e um zero aqui viraria **"R$ 0,00"
  pintado como fato** no Painel. A consistência com a `0071` e a regra do zero fabricado vencem.
- **Partes com gate extra** (projeção e ano/série em `totais_do_painel`; `a_faturar` e `horas`
  em `resumo_de_faturamento`): `coalesce(... in (select espacos_onde_posso(...)), false)` decide
  entre calcular e devolver `null`, **sem levantar**.
- `posso_no_setor` **não** é régua de soma (responde verdadeiro para setor nulo,
  `0060_faturamento.sql:594`; dívida 250). A única exceção é o portão de `horas`, que copia
  **literalmente** o de `horas_a_faturar` (`0071:1389`), porque ali o objetivo é repetir a aba.

#### 7.2.3 Assinaturas

| Função | Assinatura | Verbo da guarda | Herdada? |
|---|---|---|---|
| `totais_do_painel` | `(p_espaco uuid, p_competencia date) returns jsonb` | nenhum (partes: `ver_dre_analises`, `ver_contas`); chama `gasto_por_setor` por dentro para a parte `por_setor` | Escala 1, com os 🆕 da §6.2 |
| `gasto_por_setor` | `(p_espaco uuid, p_de date, p_ate date) returns jsonb` | `ver_dre_analises` 🆕 | Escala 1 |
| `orcado_versus_realizado` | `(p_espaco uuid, p_competencia date) returns jsonb` | `ver_orcamento` 🆕 | Escala 1 |
| `resumo_de_contas` | `(p_espaco uuid) returns jsonb` | `ver_contas` | nova |
| `resumo_comercial` | `(p_espaco uuid, p_competencia date) returns jsonb` | `ver_comercial` | nova |
| `resumo_de_vendas` | `(p_espaco uuid, p_competencia date) returns jsonb` | `ver_vendas` | nova |
| `resumo_de_contratos` | `(p_espaco uuid) returns jsonb` | `ver_contratos` | nova |
| `resumo_de_faturamento` | `(p_espaco uuid, p_competencia date) returns jsonb` | `ver_faturamento` (partes: `ver_contratos`, `faturar`) | nova |
| `resumo_de_suporte` | `(p_espaco uuid, p_competencia date) returns jsonb` | `ver_suporte` | nova |

`gasto_por_setor` recebe `p_de`/`p_ate` (contrato da Escala): as duas guardas de nulo, e
`p_de <= p_ate` (`22023`).

**Auxiliares internas**, `immutable` ou `stable`, **sem grant**:
`em_centavos(numeric) returns bigint` (`round(coalesce(v, 0) * 100)::bigint`, molde da Escala);
`fuso_do_espaco(uuid) returns text` (a mesma `coalesce` de `hoje_no_espaco`,
`0064:320-323`, `security definer` porque lê `calendarios_expediente`);
`mensalizar_valor(numeric, text) returns numeric` (§6.7).

**Cast explícito em `date_trunc`**: `pg_catalog.date_trunc('month', x::timestamp)` — cast
implícito é a família de ambiguidade entre PGlite 18.3 e produção 17.6 (Escala, MI9).

#### 7.2.4 Índices — medidos, não supostos

O plano roda `explain (analyze)` de cada função no PGlite com o seed de volume (§10.2) **antes**
de criar índice, registra o resultado, e cria **só** os que tirarem a mediana de 3 execuções de
cima do teto de **300 ms** (o teto da Escala, §7.3 dela). Candidatos:

| Candidato | Serve |
|---|---|
| `transacoes (espaco_id, tipo, data) where not efetivada and transferencia_id is null` | vencidos, 7 dias, projeção de fim de mês |
| `oportunidades (espaco_id, estagio, data_prevista)` | funil e fechamento vencido |
| `pedidos (espaco_id, status, aprovado_em)` | aprovados no mês, rascunhos com desconto |
| `faturas (espaco_id, emitida_em) where status = 'emitida'` | faturado no mês |
| `contrato_cobrancas (espaco_id, vencimento) where faturada_em is null and cancelada_em is null` | a faturar |
| `chamados (espaco_id, resolvido_em)` | % no SLA no mês |

Já existem e servem: `idx_contratos_status`, `idx_contratos_data_fim`, `idx_chamados_fila`,
`idx_pedidos_status` (lidos em `0054`/`0057`/`0064`).

#### 7.2.5 Grants

Para cada uma das nove, **assinatura completa em cada linha**, grant fino depois:

```sql
revoke all on function public.<nome>(<assinatura>) from public, anon, authenticated;
grant execute on function public.<nome>(<assinatura>) to authenticated;
```

As auxiliares: só o `revoke` (as três pernas). ⚠️ Sem `authenticated` no revoke, o grant
explícito que o martelo de privilégios deu sobrevive — foi o que abortou a primeira aplicação da
`0071` em produção (asserção F2, `ROADMAP-EMPRESA.md`, "Aplicação em produção — 24/09").

#### 7.2.6 Asserções (bloco M, o último executável)

Na mesma transação, aferindo **só o que o arquivo cria**:

- as nove existem com **uma** assinatura cada (`pg_proc` por nome = 1: `create or replace`
  com assinatura diferente cria **sobrecarga** calada, `0071:767-769`);
- todas `prosecdef`, `provolatile = 's'`, `proconfig` com `search_path=""`, marcador `-- 0073 `
  na primeira linha do `prosrc`;
- `has_function_privilege('anon', ..., 'execute') = false` e `('authenticated') = true` nas
  nove; `false` para `anon` **e** `authenticated` nas auxiliares;
- nenhuma das nove contém `current_date` no corpo (varredura do `prosrc`);
- cada índice criado existe pelo nome.

⚠️ **Plano com passada incompleta** (a migration partida em tarefas, §10.7): o bloco de
asserções **nasce parcial** e cresce a cada tarefa, aferindo só o que existe naquele momento.
Asserção que falha dá `raise` → rollback de tudo → todos os casos vermelhos pelo mesmo motivo,
apagando o sinal (`docs/HARNESS.md:175-191`, duas vezes medido).

#### 7.2.7 Rollback

`rollback/0073_down.sql`: `drop function` das nove e das três auxiliares (auxiliares **por
último**: `language sql` resolve nome na criação), `drop index` dos criados. Provado
sobe-desce-sobe no PGlite.

### 7.3 Aplicação em produção — só com a palavra do dono

🔴 **Nenhuma tarefa de execução aplica migration em produção.** A aplicação é a **T19** (§10.7),
fora da execução, **depois do portão de fecho verde**, com autorização do dono **na hora,
naquela conversa**.

**A ordem: migration primeiro, deploy depois.** As duas migrations **só acrescentam** (uma
tabela, funções, índices); nada é apagado ou renomeado, então a regra 5.2 do
`ROADMAP-EMPRESA.md` (frontend primeiro quando a migration apaga RPC) não se aplica.

**O que fica no ar entre a aplicação e o deploy:** o Painel antigo, **intacto**. Ele não chama
nenhuma das dez funções novas nem lê a tabela nova. Nenhum número muda para ninguém nesse
intervalo. Se o deploy sair **antes** da migration por engano, o Painel novo degrada (§9.2):
cada bloco mostra o erro próprio (`PGRST202`/`42P01` reconhecidos por `ehTabelaAusente`,
`lib/tabelaAusente.ts`), a personalização cai no padrão sem gravar, com um aviso — **nunca R$
0,00**.

**O roteiro** (o de toda migration deste projeto, `CLAUDE.md`):

1. **Pré-voo, só leitura**: `select version()` (esperado 17.6); nenhum dos nomes novos existe
   (`pg_proc`, `pg_class`); foto de antes (contagem de funções com marcador `-- 0071 `,
   policies, e as contagens de `transacoes`, `oportunidades`, `pedidos`, `contratos`,
   `faturas`, `chamados`).
2. **Ensaio a seco**: listar as instruções que o separador produz e conferir **por categoria**
   contra o arquivo (o separador já descartou comando precedido de comentário, 01/08). O corpo
   com dollar-quoting chega como uma instrução.
3. **Aplicar pelo pooler** (`aws-1-sa-east-1`, sessão, `lock_timeout`), **instrução por
   instrução**, conferindo o `rowCount`, `0072` e depois `0073`. As asserções rodam no fim de
   cada uma **contra o banco real** — foi assim que a F2 da `0071` foi pega.
4. **Foto de depois**: nove funções com o marcador `-- 0073 ` e uma com `-- 0072 `
   (`registrar_placar_do_hoje`), a tabela com quatro policies, grants como o esperado
   (inclusive `execute` de `authenticated` em `ids_de_bloco_validos`), dados de negócio
   **idênticos** aos de antes.
5. **Prova por comportamento, sem escrever nada**: numa transação com `rollback` no fim,
   `set local role authenticated` e `set local request.jwt.claims` com o `sub` da **conta de
   teste QA** (a dona, que já existe — nenhum usuário é criado), chamar cada função para o
   espaço de teste e comparar com a soma da lista lida sob a mesma sessão. Se a conta QA de
   funcionário tiver cargo sem algum `ver_*`, a função daquele módulo tem de responder `42501`;
   se não tiver, o passo fica só com a dona — **não se altera cargo em produção para provar**.
   E um `select` na tabela nova com o `sub` da dona devolve só as linhas dela; um `insert` de
   preferência com o mesmo `sub` **passa** (é a prova, no 17.6, de que o `check` alcança
   `ids_de_bloco_validos` como `authenticated` — §7.1) e some no `rollback`.
6. Só então o **push** que publica o front (auto-deploy da Vercel).

---

## 8. Front

### 8.1 Arquivos

| Onde | O que |
|---|---|
| `features/empresa/pages/PainelPage.tsx` | reescrita: a casca da §5.1. O docblock cita `12.5`/`2.5` e esta spec |
| `features/empresa/components/painel/` | `registroDeBlocos.ts`, `reguaDoHoje.ts`, `resumosDoPainel.ts`, `formulasDoPainel.ts` (puras); `BarraDoPainel.tsx`, `BlocoDoPainel.tsx`, `ListaDeBlocos.tsx`, `ModoPersonalizar.tsx`, `GavetaDeEscondidos.tsx`; a faixa (`FaixaHoje.tsx`, `TrilhaDoHoje.tsx`, `ItemDoHoje.tsx`, `PlacarDoHoje.tsx` (D21), `AvisoAoVivoDoHoje.tsx`); os onze corpos (`CorpoResultadoCaixa.tsx` … `CorpoUltimosLancamentos.tsx`) |
| `features/empresa/components/graficos/` | `RioFluxo.tsx` evoluído (morph, mira, rótulos que andam, partículas em canvas); novos pequenos gráficos: `Projecao13Semanas.tsx`, `FunilDoPainel.tsx`, `BarrasPorSetor.tsx`, `OrcadoPorCentro.tsx`, `PilhaDeSla.tsx`, `ReguaDe90Dias.tsx` |
| `components/ui/` (compartilhados) | `Recolhivel.tsx` evoluído (§5.6); `NumeroVivo.tsx` (odômetro); `Esqueleto.tsx`; `AvisoDeListaParcial.tsx` (o *"Mostrando N de M"* dos destinos, §8.9, extraído do molde de `TitulosPorFaixa.tsx:492-497`); `movimento.tsx` (provedor + `useMenosMovimento`); `useApareceu.ts` (observador de aparição) |
| `features/empresa/components/terminal/` (compartilhados da Empresa) | `NumeroLider.tsx` (número com faixa de acento), `LinhaDeRazao.tsx` (razão pontilhada em mono, indexada `(a) (b)`), `LinhaDeVariacao.tsx`, `SeloDeTrilha.tsx`. `CabecalhoDeBloco` (`components/financeiro/CabecalhoDeBloco.tsx:23-36`) é **reusado**; se o plano o mover para uma pasta comum, é mover puro |
| `lib/services/painel.ts` | uma função por RPC, cada uma passando a resposta por um **leitor** |
| `lib/painel/leitores.ts` | leitores puros que validam a forma do `jsonb` e devolvem tipos do app. **Nenhum `as` sobre retorno de RPC** — a sonda de compilação do fecho (`docs/HARNESS.md` §4) não terá o que remover |
| `lib/services/preferenciasDoPainel.ts` | `lerPreferencias`, `salvarPreferencias` (upsert por `usuario_id,espaco_id`), `registrarPlacar` (a RPC `registrar_placar_do_hoje`, D21) |
| `lib/services/transacoes.ts` | `listarUltimosLancamentos` (§6.11) |
| `lib/hooks/usePainel.ts` | `useTotaisDoPainel` (que serve os blocos 1 e Resultado), `useOrcadoVersusRealizado`, `useResumoDe<Modulo>`, `useFaixaHoje` (`useQueries`), `useUltimosLancamentos` |
| `lib/hooks/usePreferenciasDoPainel.ts` | leitura + mutações otimistas (ordem/escondidos no Concluir; recolhidos agrupados) |
| `lib/hooks/invalidacaoFinanceira.ts` e mutações dos módulos | passam a invalidar a raiz `['painel']` |
| `types/database.ts` | as dez RPCs e a tabela |
| `index.css` | tokens de motion novos (§8.3) |
| seis telas de módulo | os destinos filtrados e o aviso de lista parcial (§8.9) |
| `features/empresa/mesAtivoContexto.ts` e `MesAtivoEmpresa.tsx` | `irPara(ano, mes)`, para a régua clicável (D28), com o limite de `LIMITE_MESES_FUTURO` |

**Chaves de cache:** raiz `['painel', espacoId, ...]`, com a competência e o `hoje` do fuso
(`useHojeDoEspaco`, `hooks/useExtrato.ts:72`) na chave de quem depende deles — a virada do dia
refaz a consulta sozinha.

### 8.2 Atualização ao vivo

- `refetchInterval: 60_000` nos resumos e em `totais_do_painel` — o mesmo ritmo da fila do
  Suporte (`hooks/useSuporte.ts:33`). O TanStack **pausa com a aba oculta** (o padrão
  `refetchIntervalInBackground: false`).
- `refetchOnWindowFocus: true` **nestas** consultas (o padrão do app é `false`,
  `lib/query-client.ts:14`): ao voltar à aba, o Hoje confere.
- `placeholderData: keepPreviousData` na troca de mês: o valor velho fica até o novo chegar, e
  é daí que os números **rolam** em vez de piscar para o esqueleto.
- Escrita em qualquer módulo (baixa, aprovação, fatura, chamado…) invalida `['painel']` junto
  das chaves que já invalida (`invalidacaoFinanceira.ts`).

### 8.3 O sistema de motion

**Biblioteca:** `motion` (a antiga Framer Motion), importada de `motion/react`, com
`LazyMotion` + `domMax` (o conjunto que inclui animação de layout) para não carregar o pacote
inteiro. O Painel já é rota preguiçosa, então o custo fica no pedaço dele; o plano mede o
tamanho do chunk antes e depois.

**Onde o `motion` entra:** `layout`/`layoutId` (recolher, número que viaja, reorganização da
faixa Hoje, FLIP do Personalizar), `AnimatePresence` (itens do Hoje, blocos escondidos),
`animate()` (contagem, morph do rio), `MotionConfig` (movimento reduzido). **Não entra** em
tudo: rótulos que só trocam de texto usam CSS.

**`@dnd-kit/sortable`: é necessário.** O `@dnd-kit/core` instalado (`package.json`) é usado na
Hierarquia só para arrastar para células (`GradeHierarquia.tsx`, `CelulaDaGrade.tsx`); reordenar
lista precisa de `SortableContext`, `useSortable`, `arrayMove` e, para o teclado,
`sortableKeyboardCoordinates` — que moram no pacote `sortable`. A versão é a compatível com
`@dnd-kit/core@^6.3.1`, conferida no plano com `npm view`.

**Tokens** — os existentes são a base; os novos entram em `index.css` (`:root`) e num espelho
TS `lib/movimento.ts`, com **um teste que compara os dois** (a lição da dívida 303, em que
`DURACAO_SAIDA_MS` espelhava um token à mão):

| Token | Valor | Origem |
|---|---|---|
| `--duration-fast` / `-base` / `-slow` / `-folha` | 120 / 180 / 240 / 400 ms | existentes (`index.css:563-569`) |
| `--ease-glass`, `--ease-saida` | curvas existentes | `index.css:521-525` |
| `--duration-contagem` | 800 ms | a contagem do hero atual (`PainelPage.tsx:52`) |
| `--duration-frente` + folga | 620 ms + 170 ms | a frente do tempo da B2 (`proposta-B2.html:868`) |
| `--duration-chegada` | 1.200 ms (teto) | D9 |
| `--passo-cascata` | 60 ms | ponto de partida; o teto manda (o último bloco acima da dobra começa até 900 ms) |
| `MOLA` (TS) | `{ type: 'spring', stiffness: 230, damping: 25, mass: 1 }` | B2 (`proposta-B2.html:823`) |
| `MOLA_FIRME` (TS) | `{ stiffness: 320, damping: 33, mass: 1 }` | B2 (`:824`), o número que viaja |

**As peças:**

- **`ProvedorDeMovimento` + `useMenosMovimento()`** — **o reduced-motion num lugar só.** Lê
  `matchMedia('(prefers-reduced-motion: reduce)')` e **ouve a mudança** (o `useContagemAnimada`
  de hoje lê uma vez, `PainelPage.tsx:31-34`). Envolve a página em
  `<MotionConfig reducedMotion={menos ? 'always' : 'never'}>`: `motion` e os efeitos próprios
  (contador, partículas, frente, pulso) leem **a mesma** fonte. Com ele ligado: fades de
  `--duration-fast`, números prontos, gráficos já desenhados, partículas **não montam**, nada
  voa, a faixa Hoje troca sem travessia.
- **`useApareceu(ref)`** — **um** `IntersectionObserver` compartilhado pela página. Diz quando
  o elemento entrou na tela pela primeira vez. Respeita esqueleto (só conta com dado), bloco
  recolhido e bloco escondido.
- **`NumeroVivo`** — o odômetro: cada dígito é uma fita vertical movida **só por
  `transform`**, `tabular-nums`, largura final reservada desde o zero. **Conta ao aparecer**,
  uma vez por valor (D18; volta a animar só quando o valor muda, e, se mudou fora da tela, rola
  quando a pessoa chegar nele). Contagem honesta: cada dígito sobe do 0 ao seu valor, sem volta
  extra; em dinheiro só os centavos dão uma volta (crítica da passada 2 da B2). Datas, horas,
  códigos (`12.5`) e anos **não contam**. O **flash** é uma camada por cima com a cor do
  bom/ruim animando **`opacity`** (animar `color` sairia da regra transform/opacity), em todo número que muda, neutros em roxo (D19).
- **`Esqueleto`** — cada corpo de bloco sabe se desenhar em `carregando` com **a mesma grade**
  do estado pronto (clone, não retângulos soltos), alturas mínimas iguais; a troca é por
  opacidade. O brilho vive menos de 1 s.
- **Frente do tempo** — na troca de mês, `sentidoDaTroca(de, para)` (pura) decide o lado; uma
  linha de acento varre a página pelo lado de onde o mês vem, e cada elemento atualiza no
  instante em que a frente passa pela sua posição horizontal — **menos os números de hoje, que ela atravessa sem mexer** (§6.0a) — (atraso lido de uma vez só, antes de
  mexer no DOM, como a B2 faz para não forçar layout por elemento).
- **Chegada** — `atrasosDaCascata(n, passo, teto)` (pura): cabeçalho, itens do Hoje um a um,
  blocos de cima para baixo; tudo acima da dobra termina em até 1,2 s. Abaixo da dobra, cada
  bloco chega quando aparece.
- **Gráficos** — desenham em cascata interna na primeira aparição (o rio pela varredura que
  revela a curva, as barras uma a uma, as pilhas segmento a segmento, a régua de 90 dias do mais
  próximo ao mais distante); toda troca de dado é interpolada. **Barras e pilhas animam por
  `scaleX`/`scaleY`**; **o rio interpola a geometria do caminho** quadro a quadro — a única
  exceção aceita (D9), confinada ao SVG. Por isso o **`recharts` não entra nos gráficos do
  Painel**: ele anima atributos de geometria (`x`, `width`, `height`), fora da exceção.
- **Mira** — nos gráficos de tempo, linha-guia vertical que segue o ponteiro com suavização;
  nas listas de barras, faixa horizontal que desliza entre as linhas; o item em foco cresce, os
  vizinhos recuam, a etiqueta entra e sai com movimento. **No teclado**, Tab entra no gráfico e
  as setas percorrem os itens (a etiqueta vira o nome acessível). **No toque**, sem mira: tocar
  abre o módulo (D29).
- **Partículas do rio** — `canvas` atrás do SVG. **Entradas correm para a direita acima da base,
  saídas para a esquerda abaixo** (D9, sentidos opostos; o rio atual faz as duas para a direita,
  `RioFluxo.tsx:309-326`). 62% na linha, maiores e com rastro, o resto derivando por dentro
  (crítica da passada 2 da B2). A densidade acompanha o volume do mês. **Param** fora da tela,
  com a aba oculta, com o bloco recolhido e no movimento reduzido. As cores são lidas dos tokens
  (`--color-accent`, `--color-negative`) e **relidas na troca de tema**.
- **Pulso do SLA em risco** — o único outro movimento contínuo, no item do Hoje e na linha "Em
  risco" do bloco Suporte, **em fase** (o atraso da animação é calculado de um relógio comum).
  Só quando há risco.
- **Faixa Hoje viva** — `diffDoHoje(anterior, atual)` (pura) classifica cada tipo: **entrou**
  (cai no lugar com uma varredura de luz e o selo "nova", que some sozinho), **diminuiu**
  (contador rola, flash verde), **zerou** (confirma no lugar — fundo verde, traço risca a
  frase, selo "✓ resolvido", contador rola até 0 — e então sai; as de baixo sobem em onda),
  **atravessou** (quando uma trilha perde o que a outra ganha no mesmo tipo de área — o chamado
  em risco que estourou —, um selo "+1" voa em arco até a outra trilha). Trilha que zera **se
  acalma** (régua recolhe, selo perde o preenchimento, "✓ em dia nesta faixa").
- **Personalizar** — entrar ergue os blocos (sombra + leve escala); arrastar com o bloco
  seguindo o ponteiro e os outros abrindo espaço (FLIP por `layout`); esconder encolhe o bloco
  para dentro da gaveta; trazer de volta faz o caminho inverso.

### 8.4 A tradução da B2 para o Volt

A B2 é uma **ilha** (`docs/HARNESS.md` §11.3): paleta, espaçamento e componentes próprios. A
regra é traduzir, e o plano entrega **referência visual + esta tabela**, nunca CSS copiado.

| Na B2 | No Volt |
|---|---|
| Variáveis de cor (`--accent`, `--positive`, `--negative`, `--warning`, `--text-*`, tema escuro) | **os tokens de `index.css`** — a B2 os copiou de lá, e a tradução é usar as classes (`text-accent-strong`, `bg-negative-soft`, …), nunca o hexadecimal |
| `--grade`, `--grade-forte` (linhas de grade) | `--color-border-glass` / `--color-border-glass-strong`. Se o contraste da grade não passar, o plano propõe **token novo em `index.css` nos dois temas**, nunca valor solto |
| `--brilho`, `--tinta`, `--tinta-texto` | superfícies existentes (`bg-surface-strong`, `text-text-primary`); nenhum token paralelo |
| Cartão com marcadores `+` nos cantos | `.cartao-terminal` (`index.css:363-379`) sobre `GlassCard` |
| Rótulo mono maiúsculo com código | `RotuloDeMicroprocesso` (já existe) |
| Número-líder com faixa de acento | `NumeroLider` (novo, compartilhado da Empresa) |
| Linhas de razão pontilhadas `(b) RECEITA ······ ▲ 3,1% R$ …` | `LinhaDeRazao` (novo) |
| `▲ +3,1% vs ago` | `LinhaDeVariacao` (novo), com o rótulo da §6.1 |
| Odômetro | `NumeroVivo` (novo, `components/ui`) |
| Mola `mola(230,25)` gerada em `linear()` | `MOLA` do `motion` (mola em JS; não precisa de `linear()` em CSS) |
| Selos das trilhas | `SeloDeTrilha` sobre `Badge` (cantos quase retos, 2 px) |
| Consultor como linha de console `[26/09 08:14] ›` com números realçados | `CorpoConsultor`; os números do texto do insight são realçados por uma pura `realcarNumeros(texto)` |
| Fontes Sora / JetBrains Mono / Inter | `--font-numero` / `--font-dado` / `--font-sans` (já no tema) |
| Barra de controles de protótipo ("simular", "menos movimento", tema) | **não entra** |

Direção de design na execução: skill **`impeccable`**, a única de interface.

### 8.5 A barra do Painel

`nome da empresa · mês ativo · N lançamentos` (a barra de status atual,
`PainelPage.tsx:151-162`, com o **N vindo de `totais_do_painel.mes.quantidade`**), a régua de
meses da B2, clicável (D28), **Recolher tudo / Expandir tudo** e **Personalizar**.
Personalizar só aparece com dois ou mais blocos ao alcance.

### 8.6 Acessibilidade

- **Recolher**: o Disclosure da fase 1 (botão nativo, `aria-expanded`, `aria-controls`,
  `aria-labelledby` no título; o painel não repete `role="region"`), resumo com `role="alert"`
  no erro e `role="status"` no "apurando…" (`Recolhivel.tsx:126-141`).
- **Faixa Hoje**: uma `<section aria-labelledby>` com três listas (`<ul>`) rotuladas pela
  trilha; cada item é **um link** com nome completo ("Contas: 3 títulos a pagar vencidos, R$
  14.870,40. Abrir fila").
- **`aria-live` sem tagarelar**: **uma** região `role="status"` `aria-live="polite"`
  `aria-atomic="true"`, fora da vista. Ela fala **só** quando `diffDoHoje` não é vazio, **nunca**
  na primeira carga, **nunca** na troca de mês, **uma** mensagem por atualização (as mudanças
  agrupadas: *"Faixa Hoje: 1 pendência nova em Suporte; resolvido em Contas, títulos a pagar
  vencidos."*). A mensagem é uma pura (`mensagemAoVivo(diff)`), testada.
- **Números animados**: o nome acessível é **o valor final** desde o início (`aria-label` no
  `NumeroVivo`), e os dígitos que rolam são `aria-hidden`. O leitor de tela nunca ouve a
  contagem.
- **Arrastar por teclado**: `KeyboardSensor` do dnd-kit (Espaço pega, setas movem, Espaço
  solta, Esc cancela) com instruções e anúncios em pt-BR (*"Bloco Vendas pego. Posição 5 de
  11."*), **e** os botões Mover para cima/baixo, que não exigem aprender o gesto (B2).
- **Foco**: entrar em Personalizar → foco no título do modo; esconder → foco na alça do
  próximo bloco; trazer de volta → foco no bloco devolvido; Concluir/Cancelar → foco de volta em
  Personalizar. Recolher tudo não move o foco.
- **Gráficos**: focáveis por Tab, navegáveis por setas, cada ponto com nome acessível; a
  alternativa textual é a linha de razão do bloco.
- **Alvos de 44 px** e zero aviso novo de `jsx-a11y` (padrão desde a Fase 22).

### 8.7 Tema escuro

Tudo por token, então os dois temas saem juntos. O que precisa de cuidado explícito: o
`canvas` das partículas (lê os tokens por `getComputedStyle` e relê quando a classe de tema do
`html` muda), as cores do flash (tokens `positive`/`negative`/`accent`, que já têm variante
escura) e a grade dos gráficos. O teste `contraste-tokens.spec.ts` ganha os textos novos da
faixa e dos blocos nos dois temas.

### 8.8 Polaridade (a cor do bom e do ruim)

`polaridadeDe(metrica)` (pura) devolve `sobe_bom`, `sobe_ruim` ou `neutro`, e a cor do flash e
do triângulo sai dela: **despesa que sobe = vermelho** (D9). A lista inicial é a da B2
(`proposta-B2-notas.md:97-99`), aceita pelo dono (D13).

### 8.9 Os destinos filtrados nos módulos

Cada item do Hoje leva à fila **já filtrada**. Seis telas ganham o filtro pela URL, no molde
que já existe (`?aba=` de Vendas, `?situacao=` de Contratos: `useSearchParams` com `replace`,
valor desconhecido cai no padrão):

| Item | Destino | O que a tela ganha |
|---|---|---|
| `contas.pagar_vencidos` / `receber_vencidos` | `/empresa/contas?aba=pagar\|receber&faixa=vencidos#bloco-titulos` | parâmetro `faixa` (`vencidos`, `7dias`) no bloco de títulos, que mostra só aquele recorte com o aviso "filtrado: vencidos · limpar". Hoje há só `?aba=` (`destinoDeTitulo.ts:33-35`) |
| `contas.pagar_7d` / `receber_7d` | `...&faixa=7dias#bloco-titulos` | idem (a janela de 7 dias da §6.10) |
| `contas.cartao_vencida` / `cartao_7d` | `/empresa/contas?cartoes=vencida\|7dias#bloco-contas` | parâmetro **`cartoes`** (revisão 3): o bloco do cartão (`CartaoDeCredito.tsx`, que hoje desenha todo cartão ativo, `:58`) mostra **só os cartões** cuja fatura a pagar (`faturaAPagar`) casa o recorte — `vencida`: `total > 0` e vencimento antes de hoje; `7dias`: `total > 0` e vencimento de hoje a hoje + 7 —, com o aviso *"filtrado: faturas vencidas · limpar"*, e o "hoje" de `useHojeDoEspaco`. A pura `cartaoNoRecorte(fatura, recorte, hoje)` é a mesma regra do SQL (caso de paridade). A âncora `#bloco-contas` já abre as **duas** seções dela, `contas` e `cartao` (`blocosDeContas.ts:42`) |
| `contas.conciliacao_aberta` | `/empresa/contas?conciliacao=abertas#bloco-conciliacao` | parâmetro **`conciliacao`** (revisão 3): o painel de conciliação já recebe a conta de fora (`PainelDeConciliacao({ contaId })`, `PainelDeConciliacao.tsx:89`, com o estado inicial em `:105`) e hoje a `ContasPage` passa `null` (`ContasPage.tsx:389`), caindo na primeira conta conciliável (`:106`). Com `?conciliacao=abertas`, a `ContasPage` passa a conta da conciliação aberta **mais antiga** e o seletor do painel lista **só as contas com conciliação aberta** — as de `resumo_de_contas.conciliacoes_abertas` (§6.3), da mesma resposta que deu a contagem —, com o aviso *"filtrado: conciliações abertas · limpar"* |
| `suporte.sla_estourado` / `sla_em_risco` | `/empresa/suporte?sla=estourado\|em_risco` | o filtro da fila (`FiltroDaFila`, `services/suporte.ts:55-57`) passa a nascer da URL; hoje é só estado (`SuportePage.tsx:61-62`) |
| `suporte.sem_responsavel` | `/empresa/suporte?responsavel=sem` | idem |
| `comercial.fechamento_vencido` | `/empresa/comercial?aba=oportunidades&filtro=fechamento_vencido` | parâmetro `filtro` na lista de oportunidades |
| `vendas.desconto_a_aprovar` | `/empresa/vendas?aba=pedidos&filtro=desconto_a_aprovar` | parâmetro `filtro` na lista de pedidos, com a regra da D24 numa pura `esperaAprovacaoDeDesconto(pedido, vinculos, cargos)`: o autor sem alçada sai de `vinculosDoEspaco` (`services/espacos.ts:95`) e `listarCargos` (`services/hierarquia.ts:224`), que todo membro lê (`espaco_membros_select`, `0022_tenancy.sql:277-279`; `cargos_select`, `0030_setores_e_cargos.sql:139-140`). Um caso de paridade compara a pura com o SQL da §6.6 |
| `contratos.vencido` / `encerramento_vencido` / `aviso_vencimento` / `em_analise` | `/empresa/contratos?situacao=vencido\|encerramento_vencido\|a_vencer\|em_analise` | **quatro** valores novos em `FiltroDeContrato` (`services/contratos.ts:110`, hoje `andamento`/`encerrados`/`todos`): os três derivados filtram por `situacaoDoContrato` sobre o recorte `andamento`; `em_analise` é o status gravado |
| `faturamento.cobrancas_a_faturar` | `/empresa/faturamento?de=<vencimento mais antigo>&ate=<fim do mês corrente>` | o período (`FaturamentoPage.tsx:73-74`) passa a nascer da URL — com `de` = `a_faturar.ate_fim_do_mes_corrente.mais_antigo`, a lista mostra exatamente o recorte do item |
| `faturamento.horas_a_faturar` | `/empresa/faturamento#horas-a-faturar` | âncora na seção de horas |

**Regra de coerência — o que vale, e o que não vale ainda.** O **critério** do filtro é o
mesmo do item (a paridade da §10.2 prova do lado do banco; as puras de destino têm caso de
paridade com o SQL). Mas o **tamanho** da lista só bate com a contagem **enquanto a lista
couber numa consulta**: o número do Hoje vem do banco sem teto (§6), e a fila de destino ainda
lê lista crua, que o PostgREST corta em **1.000 linhas** (a paginação é a Escala 1, D10). Com
mais de 1.000 no recorte, o item diria 1.234 e a fila mostraria 1.000 — calada.

**O tratamento desta fase** é o molde que a casa já usa em Contas: quando a lista chega **menor
que a contagem do banco**, o destino diz, no lugar do rodapé, *"Mostrando 1.000 de 1.234 — a
contagem é a do banco; a lista completa chega com a paginação."*
(`TitulosPorFaixa.tsx:492-497`: *"Mostrando {n} de {m} títulos desta faixa — o total é o do
banco"*). A contagem **M** que o destino compara é a do **mesmo resumo** que o Painel leu (a
mesma `queryKey`, servida do cache; o destino não faz conta própria), e **nenhuma soma da lista
visível aparece como total**. Componente compartilhado `AvisoDeListaParcial`, com
`data-lista-parcial` para o teste.

**Onde o aviso é obrigatório — as seis listas que o PostgREST pode cortar**, uma por tela de
destino, e o arquivo que a desenha:

| Tela | Lista (a leitura que pode passar de 1.000 linhas) | Arquivo |
|---|---|---|
| Contas | títulos filtrados por `faixa` (a view `titulos_em_aberto`, `services/titulos.ts:49-64`) | `components/financeiro/TitulosPorFaixa.tsx` |
| Suporte | a fila (`listarFila`, `services/suporte.ts:137-148`) | `SuportePage.tsx` |
| Comercial | oportunidades (`useOportunidades`) | `components/OportunidadesDoEspaco.tsx` |
| Vendas | pedidos (`usePedidos`) | `components/PedidosDoEspaco.tsx` |
| Contratos | contratos (`useContratos`) | `ContratosPage.tsx` |
| Faturamento | cobranças faturáveis (`listarCobrancasFaturaveis`, `services/faturamento.ts:252-272`) | `FaturamentoPage.tsx` |

**Não precisam** do aviso, e por quê: os cartões e as conciliações (limitados pelo número de
contas da empresa, e a conciliação por `uq_conciliacoes_aberta`); as horas a faturar (chegam
dentro do `jsonb` da RPC `horas_a_faturar`, uma linha só). A lista das seis é **dado** em
`features/empresa/components/painel/destinosDoHoje.ts` (item → rota, parâmetro, arquivo da
lista, `listaPodeCortar`), e o teste-armadilha da §10.1 lê dali.

| Caminho | O que custa | O que entrega |
|---|---|---|
| **Este (D33, escolhido pelo dono em 27/09)**: aviso de lista parcial nas seis listas | 1 componente + ler a contagem do resumo em 6 telas (dentro da T16) | nenhuma divergência **calada**: a tela diz quantas linhas faltam e de onde vem o número |
| Paginar as seis filas nesta fase | puxar para cá 6 das 20 leituras da Escala 1 (serviço com `Lista<T>`, `count`, ordenação estável, rodapé "N de M" e `optimisticList` na forma nova — as T1, T4, T6 dela), mais ~3 tarefas | a fila completa, página a página |

A paginação fica na Escala 1 porque é a fase inteira dela (D10) e o volume de produção hoje está
**longe do teto** (foto de 24/09: 15 chamados, 5 pedidos, 13 oportunidades, 6 contratos, 17
faturas, 478 transações em 28 espaços — `ROADMAP-EMPRESA.md`, "Aplicação em produção — 24/09").
Dívida 317 registra o que a Escala 1 fecha.

---

## 9. Estados

### 9.1 Carregando

Cada bloco desenha o próprio esqueleto (clone da grade, §8.3) até a sua consulta resolver;
blocos resolvem **independentes** (um lento não segura os outros). A faixa Hoje mostra o
esqueleto das três trilhas enquanto **qualquer** fonte estiver em voo, e **nunca** diz "nada
pedindo ação hoje" antes de todas responderem. Com o vínculo em voo, nenhum bloco de módulo
monta e o atalho "Lançar" não pisca (`PainelPage.tsx:120-141`).

### 9.2 Erro — nunca R$ 0 fabricado

- **Bloco**: `role="alert"` com *"Não consegui carregar {área} agora."* e **Tentar de novo**
  (refaz a consulta). Recolhido: *"não consegui apurar agora"*. Nenhum número.
- **`42501` de verbo** (o dono tirou o verbo com a pessoa na tela): *"Seu cargo não dá mais
  acesso a {área}."* — erro, **nunca** "nada pendente" (a regra que a Hierarquia fixou para
  Suporte e Contratos). Na próxima leitura do vínculo, o bloco some.
- **Parte `null`** (projeção sem `ver_contas`, a faturar sem `ver_contratos`, horas sem
  `faturar`): a linha **não aparece**. Não é erro.
- **Faixa Hoje com uma fonte em erro**: mostra os itens das outras e uma linha *"Não consegui
  conferir {área} agora."* — sem afirmar que ali não há pendência.
- **Função ausente** (deploy antes da migration): o erro do bloco, e a personalização em padrão
  com o aviso *"Não consegui guardar suas preferências agora."*
- **Gravar preferência falhou**: aviso de erro, rascunho volta ao salvo (§5.5).
- **Gravar o placar falhou**: sem aviso — o placar é motivação, não dado de negócio; a próxima
  atualização manda de novo o que ainda não foi gravado (a RPC une, então repetir não
  duplica). A faixa continua mostrando o placar que o aparelho viu.

### 9.3 Vazio que explica

- **Faixa Hoje sem nada**: *"Nada pedindo ação hoje."*, com as linhas carimbadas em cascata
  (B2). Só quando **todas** as fontes responderam.
- **Bloco com fonte respondida e sem movimento**: o zero **é** verdadeiro e aparece (a função
  respondeu); o gráfico diz por quê: rio sem movimento → *"Nenhum lançamento nestes seis meses.
  Lançar"*; funil vazio → *"Nenhuma oportunidade no funil. Abrir Comercial"*; Suporte sem
  chamado aberto → *"Nenhum chamado aberto."*; Orçamento sem centro → *"Nenhum orçamento para
  {mês}. Planejar"*.
- **Empresa recém-criada**: tudo acima junto — Hoje vazio verdadeiro, blocos com zero
  verdadeiro e o vazio que convida à primeira ação.

### 9.4 Cargo que não vê nenhum módulo, e cargo sem fonte para o Hoje

- **Nenhum módulo com bloco ao alcance**: o que o Painel faz hoje (`painelEnxuto`,
  `PainelPage.tsx:140-141`) — **o bloco 1 com o saldo, as entradas e as saídas do que a pessoa
  alcança** e o atalho **Lançar**. Personalizar não aparece (um bloco só).
- **Nenhum módulo que alimente a faixa** (Contas, Comercial, Vendas, Contratos, Faturamento,
  Suporte) — por exemplo o cargo só com Consultor, que vê o bloco 1 e o bloco Consultor, ou o
  cargo só com Orçamento: **a faixa Hoje não aparece**. Sem nenhuma fonte, dizer "nada pedindo
  ação hoje" seria afirmar algo que ninguém conferiu.
- ⚠️ O atalho **Lançar** segue a regra de hoje: aparece só quando **não há nenhum bloco além do
  1**. O cargo só com Consultor vê o bloco do Consultor e **não** vê o atalho — é o que o código
  faz (`PainelPage.tsx:140-141` inclui `veConsultor`), embora a aceitação escrita na spec da
  Hierarquia (§7, caso 1) diga "hero de saldo próprio e atalho". Esta spec segue o código que o
  dono aprovou no ar.

### 9.5 Todos os blocos escondidos

*"Todos os blocos estão escondidos."* com **Personalizar** e **Restaurar padrão**. A faixa Hoje
continua (esconder bloco não esconde pendência, §5.4).

### 9.6 Resumo recolhido igual ao corpo

A regra de ouro, com prova unit por bloco (§10.1): o número-chave do resumo é **a mesma string
formatada** do número-líder do corpo, saída da mesma pura sobre o mesmo objeto (a tabela dos
onze resumos está na §5.6).

### 9.7 Atualização ao vivo da faixa Hoje

A cada **60 s** com a aba visível, **ao voltar à aba**, **na virada do dia** (o `hoje` do fuso
entra na chave) e **depois de qualquer escrita** num módulo (§8.2). Entre uma resposta e outra,
o que mudou anima (§8.3) e o `aria-live` fala uma vez (§8.6). Com a aba oculta, nada roda. Se a
atualização falhar, os itens da última resposta boa **ficam** e a linha *"Não consegui conferir
{área} agora."* aparece — a faixa não esvazia por causa de uma falha de rede.

---

## 10. Testes

Pela regra do projeto (memória de 02/09 e `docs/HARNESS.md`): **unit em toda pura**, **PGlite
em toda RPC e tabela nova**, **um** teste de browser de fumaça para a fase, e **o fino no roteiro
manual do dono**. Todo `expect` negativo tem **âncora positiva** na mesma prova, e cada asserção
responde no comentário de cima: *"consegue ficar vermelha? por qual entrada?"*.

### 10.1 Unit (Node puro)

| Arquivo | Prova |
|---|---|
| `painel-registro.spec.ts` | `blocosAoAlcance` (dono vê os 11; só Consultor vê `resultado_caixa` + `consultor`; vínculo em voo não vê bloco de módulo), `ordemEfetiva` (id desconhecido cai, verbo tirado cai, bloco novo entra na posição padrão, escondido vai para a gaveta, sem verbo **não** vai), `moverBloco` |
| `painel-regua-do-hoje.spec.ts` | a trilha de cada um dos 18 tipos; ordem estável; só `quantidade > 0` aparece; faixa vazia só com todas as fontes respondidas; o contador da trilha conta filas (D15) e a trilha não soma dinheiro (D16); o placar "x de y" a partir de `{ vistas, zeradas }` (D21) |
| `painel-destinos.spec.ts` | as puras dos filtros de destino: `esperaAprovacaoDeDesconto` (autor dono e autor com `aprovar_desconto` saem; autor desligado conta — D24), as quatro situações novas de Contratos, a janela de 7 dias de Contas, o fechamento vencido do Comercial; `cartaoNoRecorte` (vencida × 7 dias, sobre a fatura de `faturaAPagar`, fatura zerada fora); `itemAoAlcance` (as duas exceções da leitura da D32: cobranças sem `ver_contratos` e horas sem `faturar` somem, os outros dezesseis seguem só o `ver` do módulo); e `listaParcial(linhas, contagem)` (aviso só quando a lista chega menor, §8.9) |
| `painel-destinos-armadilha.spec.ts` | 🔴 **TESTE-ARMADILHA do aviso de lista parcial** (revisão 3), no molde de `guarda-de-periodo-fechado.spec.ts:119-135` (lê as telas com `readFileSync`, como TEXTO, e cobra âncora positiva). Lê `destinosDoHoje.ts` e, para **cada** destino com `listaPodeCortar`, abre o arquivo da lista e exige: (a) `<AvisoDeListaParcial` presente; (b) a prop `contagem=` ligada a `contagemDoHoje(` — a contagem do resumo, nunca `.length` de lista; (c) o parâmetro de URL que a tabela declara lido (`get(faixa)`, `get(sla)`…). **Âncoras positivas**, para não passar por vacuidade: a lista de destinos com `listaPodeCortar` tem **exatamente os seis** arquivos da §8.9 e cada um existe no disco (`statSync`); a expressão regular **casa** um trecho-modelo correto escrito no próprio teste e **não casa** um trecho-modelo com `contagem={linhas.length}`; e `PainelPage.tsx`, que não desenha fila, **não** casa. **Prova por mutação** registrada no relatório da tarefa: tirar o aviso de uma das seis telas deixa o teste vermelho, com o nome do arquivo na mensagem. É o que pega um destino esquecido sem um segundo teste de browser |
| `painel-hoje-ou-mes.spec.ts` | a tabela da §6.0a como dado: para cada bloco e linha, "segue o mês" ou "de hoje"; a marca `HOJE` e o texto do leitor de tela quando o mês ativo difere do corrente |
| `painel-diff-do-hoje.spec.ts` | `diffDoHoje`: entrou, diminuiu, zerou, atravessou, nada mudou; `mensagemAoVivo`: vazia na primeira carga e sem mudança, uma frase agrupada quando muda |
| `painel-formulas.spec.ts` | `margem`, `ticketMedio`, `taxaDeGanho`, `percentualNoSla` (denominador zero → `null`); `mensalizar` (as cinco periodicidades; `unica` = 0); `periodoDeComparacao` (mês corrente, 31/03 → 28/02 e 29/02, mês passado, mês futuro); `sentidoDaTroca` |
| `painel-polaridade.spec.ts` | a polaridade de cada métrica e a cor do flash (despesa que sobe = vermelho) |
| `painel-resumos.spec.ts` | um caso por bloco: o resumo pronto contém **a mesma string** do número-líder; `carregando`/`erro` sem texto de número |
| `painel-leitores.spec.ts` | cada leitor aceita a forma certa, recusa a errada (erro, nunca objeto meio montado), converte centavos |
| `painel-preferencias.spec.ts` | serialização, `ids` válidos, restaurar padrão (ordem e visibilidade, não recolhidos) |
| `movimento-tokens.spec.ts` | os tokens de `index.css` = as constantes de `lib/movimento.ts` |
| `painel-cascata.spec.ts` | `atrasosDaCascata`: o último acima da dobra começa até 900 ms, tudo termina até 1.200 ms |
| `painel-sem-soma-de-lista.spec.ts` | **varredura**: nenhum arquivo de `features/empresa/components/painel/**` nem `PainelPage.tsx` importa `useTransacoes`, `useTitulosEmAberto` ou faz `reduce` sobre lista de serviço (a rede 2 da Escala 1, aplicada ao Painel) |
| `recolhivel-controlado.spec.ts` | sem as props novas, o `Recolhivel` usa o `localStorage` como antes (âncora: a chave `volt.blocos.contas.posicao`); com `recolhido`, ignora o armazenamento |

### 10.2 PGlite

**`migration-0072.spec.ts`** (tabela):
- dono da linha lê, insere, atualiza e apaga a própria (âncora positiva de cada verbo);
- ler a linha de outra pessoa → **0 linhas**; `update`/`delete` da linha de outra pessoa →
  **`affectedRows === 0` + releitura** provando que nada mudou (a RLS filtra; **não** é
  `42501` — a tabela não é selada);
- inserir com `usuario_id` de outra pessoa → **`42501`** (`with check`); inserir para espaço de
  que não sou membro → **`42501`**;
- `anon` → sem privilégio;
- checks: id com maiúscula, com espaço, nulo no array, 41 elementos → `23514`; id válido passa
  (âncora);
- 🔴 **o `check` alcança `ids_de_bloco_validos` como `authenticated`**: `insert` e `update` válidos **passam** sob `comoUsuario` (o caso que ficaria vermelho com a revisão 1, §7.1 — prova por mutação: revogar o `execute` no teste dá `42501`);
- `atualizado_em` muda no `update`;
- **`registrar_placar_do_hoje`** (D21): grava na linha de `auth.uid()` (âncora); duas chamadas no mesmo dia **unem** `vistas` e `zeradas` (a segunda não apaga a primeira); chamada com o `dia` gravado diferente do `hoje` do fuso recomeça o placar; a linha de outra pessoa **não muda** (releitura); `p_espaco`, `p_vistas` ou `p_zeradas` nulos → `22023`; id fora do formato → `22023`; não membro → `42501`; `zeradas` nunca contém id que não está em `vistas`;
- rollback sobe-desce-sobe.

**`migration-0073.spec.ts`** (as nove), para **cada** função:
- **conta certa**: o resultado bate com a soma feita no teste sobre o mesmo dado (âncora do
  "não mudou"), inclusive **transferência fora** e **`saldo_do_titulo`** (título com baixa
  parcial conta o resto, não a face);
- **paridade**: o mesmo ator, com `comoUsuario`, lê a lista da tabela/view sob a RLS e a soma
  bate com a função (o R1);
- **verbo**: sem o verbo → `42501` com o nome do verbo na mensagem; com o verbo → resposta
  (âncora); dono sem verbo marcado → resposta (`espacos_onde_posso` inclui o dono);
- **partes gateadas**: `totais_do_painel` sem `ver_contas` → `projecao = null` e `mes`
  preenchido (âncora); sem `ver_dre_analises` → `ano`, `serie` e `por_setor` nulos (e `gasto_por_setor` **não** é chamada — sem ela não há `42501` vazando da parte); `resumo_de_faturamento`
  sem `ver_contratos` → `a_faturar = null`; sem `faturar` → `horas = null`;
- **escopo**: cargo de escopo `setor` recebe **menos** que o dono quando há linha de outro
  setor, **igual** quando não há; escopo `proprios` recebe só o que criou (e, em
  `oportunidades`/`chamados`, o de que é responsável);
- **doutrina do nulo**: `p_espaco` nulo → `22023`; `p_competencia` nula → `22023`; competência
  que não é dia 1 → `22023`; não membro → `42501`;
- **empresa sem dado** → zeros e listas vazias (não `null`), e `pendencias` com todos os tipos
  em `quantidade = 0`;
- **datas**: `hoje` do fuso, provado com um espaço de fuso diferente de São Paulo; `timestamptz`
  perto da meia-noite cai no dia certo do fuso (`fuso_do_espaco` × `hoje_no_espaco`, paridade);
- **paridades de regra com o TS**: vencidos = soma das faixas `vencido_*` de
  `titulos_por_faixa`; `aviso_vencimento` = contratos em que `situacaoDoContrato` dá
  `a_vencer`; `mensalizar_valor` = `mensalizar`; comparação = `periodoDeComparacao`;
- **volume**: 1.500 títulos pendentes → `quantidade = 1500` e a soma de todos (nenhum `limit`
  escondido);
- **os casos que a auditoria da revisão 1 pediu**, um por achado:
  - **faturado por item**: fatura com um item do setor A (R$ 100) e um do setor B (R$ 900); o
    membro de escopo `setor` A recebe **R$ 100** em `faturado_cent` (a `faturas_select` lhe
    mostraria a fatura inteira de R$ 1.000); o dono recebe **R$ 1.000** = `Σ faturas.total`
    (âncora); quem **emitiu** a fatura, mesmo de escopo `setor`, recebe R$ 1.000 (a perna
    `fatura_emitida_por_mim`);
  - **a faturar nos três recortes** (`mes`, `anteriores`, `ate_fim_do_mes_corrente`): cobrança de agosto não faturada e cobrança de setembro, com
    hoje em setembro → `a_faturar.mes` (setembro) = 1, `anteriores` = 1,
    `ate_fim_do_mes_corrente` = 2 (a soma das duas, provando que bloco e faixa são medidas
    diferentes e reconciliáveis);
  - **fatura de cartão zerada**: `total = 0` e `paga_em` nulo **fora** dos dois itens de
    cartão; R$ 0,01 **dentro** (âncora);
  - **cartões, não faturas** (revisão 3): um cartão com **duas** faturas vencidas não pagas
    conta **1**, com o valor da mais antiga (a de `faturaAPagar`); cartão **arquivado** com fatura
    vencida **não** conta (âncora: o mesmo cartão ativo conta); `conciliacoes_abertas` lista só
    as contas com `fechada_em` nulo, da mais antiga para a mais nova;
  - **perdidas no mês**: `mes.perdidos_quantidade` conta só `perdido` com `data_fechamento` no
    mês; perdida sem data não conta;
  - **Suporte**: `no_prazo + em_risco + estourado + pausado = total`;
- **as decisões de 27/09**: desconto a aprovar **sem** o rascunho de autor dono ou com
  `aprovar_desconto` e **com** o de autor desligado (D24); `contratos.vencido` e
  `contratos.encerramento_vencido` batem com `situacaoDoContrato` (D23); cobrança única fora da
  receita recorrente (D26);
- **asserções da migration** afirmadas por leitura de catálogo; rollback sobe-desce-sobe.

⚠️ **PGlite 18.3 × produção 17.6**: nada aqui cria FK nova, mas os casos que apagam linha tratam
`23001` **e** `23503` (`CLAUDE.md`). `migration-0073.spec.ts` **não importa** de outro
`.spec.ts` (reimportar registra os testes de novo); as fábricas nascem nele.

### 10.3 Um teste de browser de fumaça

**`visual-empresa/painel-novo-fumaca.spec.ts`**, rede mockada (`page.route` +
`route.fulfill`, nunca `route.continue`), `reducedMotion: 'reduce'` (determinístico):

1. **Dono**: o Painel monta; a faixa Hoje mostra os itens dos resumos mockados, na trilha
   certa; o saldo do hero mostra **o valor final já na primeira pintura** (é a prova de que o
   movimento reduzido desliga a contagem); clicar num item do Hoje navega para o destino com o
   filtro na URL e a lista filtrada aparece. Com a lista mockada **menor** que a contagem do
   item, o destino mostra `data-lista-parcial` com *"Mostrando N de M"* (§8.9); com a lista
   igual, não mostra (âncora).
2. **Recolher tudo** → onze resumos visíveis, corpos com `display: none` computado; a chamada de
   gravação de `preferencias_do_painel` sai com os onze em `recolhidos`.
3. **Personalizar** → Esconder um bloco pelo botão → Concluir → a gravação sai com o id em
   `escondidos`, e o bloco está na gaveta.
4. **Cargo só com Consultor**: bloco 1 + Consultor, **sem** faixa Hoje e sem atalho Lançar
   (§9.4); e **nenhuma** chamada aos resumos dos módulos sai (a rede mockada registra as rotas
   chamadas — é a prova de que bloco sem verbo não busca, D3).

**O registro das rotas chamadas vale para os quatro passos** (um `page.on('request')` que anota
cada `/rest/v1/rpc/<nome>`), e com ele o passo 1 também afirma a leitura da D3 (§5.7, revisão
3): com o dono e o bloco Resultado **na tela e com o gasto por setor desenhado** (âncora
positiva — a lista mockada de `por_setor` aparece), **nenhuma** chamada a
`/rest/v1/rpc/gasto_por_setor` sai, e `/rest/v1/rpc/totais_do_painel` sai **uma** vez para o
mês ativo. Se o bloco voltar a buscar o gasto por setor sozinho, esse passo fica vermelho. Não é
teste de browser novo: é asserção a mais no mesmo arquivo.

Sem simular arrasto, ponteiro ou hover (a regra de 02/09).

### 10.4 Os testes do Painel atual que migram

Estes arquivos afirmam a estrutura que muda e são **migrados**, nunca afrouxados; o que afirma
comportamento que deixou de existir sai **com justificativa escrita no commit**, e o que
continua verdadeiro é reapontado para os `data-testid` novos: `painel-hub.spec.ts`,
`painel-acumulado-ano.spec.ts`, `painel-titulos-revalida.spec.ts`, `fita-caixa.spec.ts`,
`gasto-por-setor-grafico.spec.ts`, `eixo-saida-entrada.spec.ts` (inclusive a falha conhecida da
`:155`), `linguagem-terminal.spec.ts`, `recorte-visivel.spec.ts`, `ver-por-modulo-fumaca.spec.ts`,
`contraste-tokens.spec.ts` e, em `visual/`, `empresa-vistas.spec.ts`. O plano mede a lista
exata no início (`grep` por `/empresa'` e pelos `data-testid` do Painel) — a lista acima é a do
HEAD `ba23570`.

### 10.5 O roteiro manual do dono (o fino)

Com condição de parada em cada passo:

1. **Abrir o Painel de manhã.** A chegada termina em pouco mais de um segundo, sem a tela pular
   quando os dados caem. Os números contam uma vez. **O oráculo do saldo não é o Painel
   antigo** — ele soma a lista crua e erra calado acima de 1.000 lançamentos no mês, que é
   justamente o que esta fase conserta. O oráculo é a **conferência no banco**: antes do
   roteiro, o orquestrador roda, para o espaço e o mês do dono, a soma direta de `transacoes`
   (entradas e saídas do mês, `transferencia_id is null`, sem filtro de `efetivada`), sob a
   sessão da dona, e entrega os dois números ao dono. Regra:
   - mês com **menos de 1.000 lançamentos** (a barra do Painel mostra a contagem): o Painel
     novo, o antigo e a conferência **batem os três** — divergência é defeito;
   - mês com **1.000 ou mais**: o Painel novo tem de bater com a **conferência**; se diferir do
     antigo, **a diferença é a correção** (o antigo parou nas primeiras 1.000 linhas).
   Hoje nenhum espaço em produção chega perto disso (478 transações **no banco inteiro** na foto
   de 24/09, `ROADMAP-EMPRESA.md`), então o caso esperado é o primeiro.
   🔴 **PARE** se o saldo do mês diferir da conferência do banco, ou se algum bloco mostrar
   "R$ 0,00" onde há movimento.
2. **Faixa Hoje.** Os itens estão na trilha que faz sentido e clicar em um abre a fila
   filtrada **com a mesma quantidade** (com o volume de hoje, toda fila cabe numa consulta; se
   um dia não couber, o destino diz *"Mostrando N de M"*, §8.9). Resolver algo no módulo (uma
   baixa, atribuir um chamado) e voltar: o item confirma e sai, e a célula do placar fica
   verde. 🔴 **PARE** se a quantidade do item e o tamanho da lista filtrada divergirem **sem** o
   aviso de lista parcial.
3. **Trocar de mês** para trás e para a frente. O conteúdo desliza do lado de onde o mês vem, os
   números do mês rolam, o rio se transforma, as partículas correm em sentidos opostos. A linha
   de variação diz o recorte ("1–26/09 vs 1–26/08"). O Caixa, os Contratos, a faixa Hoje e as
   linhas marcadas `HOJE` **ficam parados** (§6.0a). 🔴 **PARE** se algum número marcado
   `HOJE` mudar com a troca de mês, ou se algum número do mês ficar parado.
4. **Recolher e personalizar.** Recolher um bloco: o número-chave viaja até o resumo. Esconder,
   reordenar arrastando e pelo teclado, restaurar padrão, concluir. **Abrir no celular**: a
   mesma ordem e os mesmos recolhidos. 🔴 **PARE** se a ordem não chegar ao outro aparelho.
5. **Movimento reduzido** ligado no sistema: nada conta, nada voa, as partículas somem, tudo
   aparece pronto. E **um cargo de escopo `setor`**: 🔴 **PARE** se os totais dele forem iguais
   aos do dono numa empresa com movimento em outro setor — é vazamento.

### 10.6 Portão de fecho

`lint` · `build` · `unit` · `visual-empresa` · `visual --workers=1`, **em série, projeto por
projeto**, sozinho na máquina, sem `| tail`. Mais a **sonda de compilação** (`docs/HARNESS.md`
§4) nos arquivos tocados e o grep de `TODO`/`FIXME` casado com as dívidas. Falha conhecida
pré-existente: `visual-empresa/eixo-saida-entrada.spec.ts:155`; frágeis conhecidos:
`visual/mare.spec.ts`, `contraste-tokens` (dívida 309). **O portão não se corta.**

### 10.7 As tarefas estimadas

| # | Tarefa | Natureza |
|---|---|---|
| T1 | Puras do Painel (registro, régua, diff, placar, fórmulas, polaridade, comparação, cascata, resumos, hoje × mês, filtros de destino) + unit | puro |
| T2 | `0072` (tabela com o placar, RLS, gatilho, `ids_de_bloco_validos` com `execute`, a RPC `registrar_placar_do_hoje`, rollback) + `migration-0072.spec.ts` | migração/RLS |
| T3 | `0073` parte 1: auxiliares, `totais_do_painel`, `gasto_por_setor`, `orcado_versus_realizado`, bloco M parcial + casos | migração/RLS |
| T4 | `0073` parte 2: `resumo_de_contas` (com `conciliacoes_abertas` e os itens de cartão contando **cartões**), `resumo_comercial`, `resumo_de_vendas` + casos | migração/RLS |
| T5 | `0073` parte 3: `resumo_de_contratos` (com os dois itens da D23), `resumo_de_faturamento` (faturado por item, os três recortes de "a faturar": `mes`, `anteriores`, `ate_fim_do_mes_corrente`), `resumo_de_suporte`, bloco M completo, índices medidos + casos | migração/RLS |
| T6 | Tipos, leitores, serviços, hooks, invalidação, atualização ao vivo | fronteira de tipo |
| T7 | Sistema de motion: dependências, provedor, tokens, `NumeroVivo`, `useApareceu`, `Esqueleto`, frente do tempo | UI |
| T8 | Casca da página, barra com a régua clicável (`irPara`, D28), registro ligado, estados globais, troca de mês com a regra "o mês desliza, o hoje fica" (§6.0a) | UI |
| T9 | Bloco 1: hero, rio polido (morph, mira, rótulos, partículas), projeção, acumulado | UI |
| T10 | Blocos Caixa, Resultado, Orçamento | UI |
| T11 | Blocos Comercial, Vendas, Contratos | UI |
| T12 | Blocos Faturamento, Suporte, Consultor, Últimos lançamentos (consulta própria) | UI |
| T13 | Faixa Hoje: trilhas, itens, diff animado, `aria-live`, placar e a RPC dele (D21) | UI |
| T14 | Recolher animado: `Recolhivel` controlado, resumos, número que viaja, estado no banco | UI |
| T15 | Personalizar: modo, esconder, gaveta, arrastar + teclado, restaurar, gravar | UI |
| T16 | Destinos filtrados nas seis telas (inclusive os quatro valores novos de Contratos, a pura de Vendas e, em Contas, os parâmetros `cartoes` e `conciliacao`), o `AvisoDeListaParcial` nas seis listas, `destinosDoHoje.ts` e o teste-armadilha `painel-destinos-armadilha.spec.ts` | UI |
| T17 | Migração dos testes do Painel atual + a fumaça nova | teste |
| T18 | Fecho: portão, sonda, `ROADMAP-EMPRESA`, `PENDENTE-DO-DONO`, `RETOMAR-AQUI`, dívidas | fecho |
| T19 | Aplicar `0072`/`0073` em produção e publicar (§7.3) | **fora da execução — palavra do dono** |

T2 a T5 mexem em migração e RLS: revisão cara, pelo `HARNESS.md` §1.

---

## 11. Riscos, em ordem de dano

| # | Risco | Rede |
|---|---|---|
| R1 | 🔴 Uma função `definer` **vazar** linha de outro setor ou de outro espaço (predicado copiado diferente da policy) | paridade função × lista sob RLS e caso de escopo, por função (§10.2); passo 5 do roteiro |
| R2 | 🔴 O saldo do mês **mudar** ao sair do cliente para o banco (transferência, `efetivada`, fuso reinterpretados) | caso "bate com a soma do teste" por número; passo 1 do roteiro |
| R3 | O Painel mostrar o que a aba não mostra (a faturar sem `ver_contratos`, horas sem `faturar`) ou **mais do que o membro alcança** (o total da fatura inteira para quem só vê um item dela) | partes `null` com caso próprio; faturado somado **por item** sob `fatura_itens_select`, com o caso do membro de setor (§6.8, §10.2) |
| R4 | O número do item do Hoje divergir da lista filtrada do destino | o item e o destino usam o mesmo critério, com caso de paridade das puras de destino; quando a lista não cabe numa consulta, o destino **diz** "Mostrando N de M" (§8.9); passo 2 do roteiro |
| R5 | Zero fabricado em erro, carregamento ou parte sem verbo | leitores que recusam forma errada; estados da §9; caso de parte `null` |
| R6 | O `Recolhivel` evoluído quebrar Contas | modo não controlado idêntico; `recolhivel-contas.spec.ts` sem alteração |
| R7 | Motion derrubar o fps ou impedir clique | só transform/opacity, partículas pausadas fora da tela; a B2 mediu 48,7 fps pessimista na troca de mês (`proposta-B2-notas.md:83-88`); o dono sente no roteiro |
| R8 | Movimento reduzido não desligar alguma peça | um provedor só; a fumaça roda com `reduce` e confere o valor final na primeira pintura |
| R9 | Polling de 60 s pesar no banco | teto de 300 ms por função, medido; pausa com a aba oculta |
| R10 | Deploy antes da migration | degradação da §9.2 e a ordem da §7.3 |
| R11 | Gravar preferência cair em `42501` porque o `check` chama função sem `execute` para quem grava | **medido** (§7.1): grant de `execute` a `authenticated` em `ids_de_bloco_validos`; caso PGlite de `insert`/`update` sob `comoUsuario`; asserção `has_function_privilege` e `insert` pela conta QA no banco real (§7.3, passo 5) |

---

## 12. Dívidas que a fase abre, e o que a Escala 1 passa a cobrir

A numeração continua da **311** (a última do `ROADMAP-EMPRESA.md`, "Dívidas 300 a 311").

| # | Dívida |
|---|---|
| 312 | **Recolher em dois lugares**: Contas guarda no `localStorage` (fase 1), o Painel no banco (D7). Unificar na fase do recolher nas abas (a dívida 260), com Contas migrando para `preferencias_do_painel` ou uma tabela irmã por tela |
| 313 | **Variação de estoques** (receita recorrente, vigentes, funil em aberto, chamados abertos, saldo em conta) exige **foto diária** guardada no banco; sem ela, o "vs mês anterior" dessas linhas não existe |
| 314 | **Não existe "enviado para aprovação" no pedido**: mesmo com a D24 (autor com alçada fora), o Hoje conta o rascunho com desconto que o vendedor ainda está montando |
| 315 | **SLA de primeira resposta** fora do bloco e do Hoje (a fila filtra só a resolução) |
| 316 | **`gasto_por_setor` passa a exigir `ver_dre_analises`**: quando a Escala 1 levar a função para a `HierarquiaPage` (que é de `gerir_pessoas`), terá de decidir o portão |
| 317 | **As filas de destino do Hoje não paginam** (Contas por faixa, Suporte, oportunidades, pedidos, contratos, cobranças faturáveis): acima de 1.000 linhas no recorte a tela mostra as primeiras e o aviso *"Mostrando N de M"* (§8.9). A lista completa é a paginação da Escala 1 (D33; `listarFila` com keyset, `listarPedidos`, `listarContratos`, `listarOportunidades`, `listarCobrancasFaturaveis`; e `listarTitulosEmAberto`, que o levantamento da Escala não tinha porque nasceu depois, na `0068`) |
| 318 | **Placar histórico** "dias com a faixa zerada" (fora da própria B2): o placar da D21 guarda só o dia corrente |
| 319 | **Mira por arrasto no celular** (fora da própria B2) |
| 320 | **O motion nunca é exercitado pela suíte** (a fumaça roda com movimento reduzido, como a dívida 304): a sensação é validada só no roteiro manual |
| 321 | **Faturado bruto**: nota de crédito (`10.5`) não abate a linha "faturado no mês" (D31) |

O Consultor continua montando o insight no cliente (cinco consultas, `limite: 500` em
transações): isso já é a campanha do Consultor (dívidas 262–264), e a fase não abre número novo
para ela.

**O `9.3` do mapa** ("falta fila com responsável e ação") ganha a **fila** (itens do Hoje +
filtros `?situacao=a_vencer` e `?situacao=vencido`, D23), mas continua 🟡: não há responsável.

### 12.1 O que a Escala 1 passa a cobrir sem o Painel

- **Sai da Escala 1**: `totais_do_painel`, `gasto_por_setor` e `orcado_versus_realizado`
  (**criadas por esta fase**, na `0073`), e as telas de dinheiro do Painel.
- **A Escala 1 passa a reusar** as três (não recriar) para `OrcamentoPage`,
  `AnalisesEmpresaPage` e `HierarquiaPage` (as telas da D16 dela), e herda a auxiliar
  `em_centavos`.
- **Continua na Escala 1**: a paginação das 20 leituras e o teto das 15 de risco baixo — **inclusive as seis filas de destino do Hoje**, que nesta fase só ganham o aviso de lista parcial (dívida 317);
  `dre_do_periodo`, `totais_de_pendencias` (se Contas ainda precisar), `saldo_da_carteira`,
  `totais_de_gastos`, `total_guardado_em_metas`, `totais_de_pedidos`; as redes anti-regressão.
- **A numeração dela muda**: a `0065` do plano é obsoleta; a próxima livre depois desta fase é a
  **`0074`**. O plano dela precisa de uma rodada de conserto antes de retomar (as três funções
  saem, a guarda de membro vira `42501`, a perna de transferência e o `saldo_do_titulo` entram
  nas que ficam).

---

## 13. Decisões — as vinte da revisão 1 e a da revisão 2, todas fechadas em 27/09

### 13.1 As vinte recomendações da revisão 1: aceitas

Em 27/09 o dono **aceitou as vinte** recomendações desta seção, em três blocos, e confirmou a
da comparação pelo mesmo período. Elas agora são **decisões fechadas**, D13 a D32, com o texto
e o lugar onde cada uma vira contrato na **§2.1**. O que mudou no documento por causa delas:

| Antiga | Decisão | O que mudou na spec |
|---|---|---|
| 1 | D13 | a lista de polaridades é contrato (§8.8) |
| 2 | D14 | a régua da §5.4 é contrato |
| 3 | D15 | contador de filas (§5.4) |
| 4 | D16 | a trilha não soma dinheiro (§5.4) |
| 5 | D17 | horas sem valor configurado não têm valor (§6.8) |
| 6 | D18 | contagem uma vez por valor (§8.3) |
| 7 | D19 | flash em todo número que muda (§8.3) |
| 8 | D20 | mesmo período, confirmado (§6.1) |
| 9 | D21 | **escopo novo**: coluna `placar_do_dia`, RPC `registrar_placar_do_hoje` e o placar na faixa (§5.4, §7.1) |
| 10 | D22 | 7 dias no Hoje, faixas de aging intactas (§6.10) |
| 11 | D23 | **escopo novo**: `contratos.vencido` e `contratos.encerramento_vencido` na trilha Atrasado, e dois filtros novos em Contratos (§6.10, §8.9). A dívida que existia para o caso de não decidir **deixou de existir** — o número 317 foi reusado para outra dívida (§12) |
| 12 | D24 | **escopo novo**: a perna do autor com alçada no SQL e a pura de destino de Vendas (§6.6, §8.9) |
| 13 | D25 | quarto segmento neutro no Suporte (§6.9) |
| 14 | D26 | cobrança única fora da receita recorrente (§6.7) |
| 15 | D27 | sem variação em estoques (§6.1) |
| 16 | D28 | **escopo novo**: `irPara(ano, mes)` no contexto do mês ativo (§5.1, §8.1) |
| 17 | D29 | toque abre o módulo (§8.3) |
| 18 | D30 | sem alternador no app (§3.2) |
| 19 | D31 | faturado bruto (§6.8) |
| 20 | D32 | item do Hoje pela régua do `ver` (§5.4) |

### 13.2 A confirmação que a revisão 2 abriu — fechada (D33)

1. **A fila de destino com mais de 1.000 linhas.** O dono **escolheu a recomendação** em 27/09
   (**D33**, §2.1): nesta fase, o destino diz *"Mostrando N de M — a contagem é a do banco; a
   lista completa chega com a paginação"*, nas seis listas que o PostgREST pode cortar (§8.9); a
   paginação completa fica na Escala 1 (dívida 317).

**Não há decisão aberta para o dono nesta revisão.** Os cinco achados da re-auditoria (§14.1)
são conserto de coerência, de destino e de prova — nenhum muda produto: a leitura da D32
(§5.4) nomeia as duas filas que já exigiam mais que o `ver` do módulo, sem reabrir a decisão.

---

## 14. Divergências registradas e os achados da auditoria

### 14.1 Os achados das auditorias externas (27/09)

Auditores: Gemini (achados 1 a 6) e Codex (7 a 10), sobre o commit `5f699b2`. O orquestrador
conferiu as citações; **cada achado foi conferido de novo no código antes de consertar**, e
nenhum foi refutado.

| # | Gravidade | Achado | Conferência | Conserto |
|---|---|---|---|---|
| 1 | crítico | `ids_de_bloco_validos` no `check` sem `execute` para `authenticated` → todo salvar em `42501` | **medido** no PGlite (sonda no scratchpad): `42501` com função `invoker` e com `definer` sem grant; OK com grant; função de gatilho não precisa | §7.1 (grant + tabela da medição), §10.2, §11 R11, §7.3 passo 5 |
| 2 | crítico | "faturado no mês" por `Σ faturas.total` sob `faturas_select` vaza os itens de outros setores | lido: `faturas_select` passa a fatura inteira se **algum** item é do setor (`0071:266-284`); o setor mora no item (`0060:105-107`) | §6.8: soma **por item** sob `fatura_itens_select`, paridade com `listarFaturasDoPeriodo`, caso do membro de setor em §10.2 |
| 3 | importante | "a faturar" do bloco (mês ativo) × do Hoje (até o fim do mês, com atrasadas) discordavam contra a promessa da §5.4 | lido: os recortes eram mesmo diferentes | §5.4 (a promessa diz o que cobre e a exceção), §6.8 (três recortes com nomes), §6.10 (rótulo do item) |
| 4 | importante | faltava a forma exata do `jsonb` de cinco resumos; a taxa de ganho não tinha as perdidas | lido | formas comuns em §6, forma de cada resumo em §6.5–§6.9; `perdidos_quantidade` em §6.5 |
| 5 | menor | fatura de cartão com `total = 0` virava item de R$ 0,00 | lido: `default 0` (`0068:531`) e total recalculado pelo saldo (`0069:783`) | §6.10: os dois itens de cartão exigem `total > 0`, com caso em §10.2 |
| 6 | menor | referência cruzada errada ("§6.1" para os portões) | lido; varredura do documento inteiro | §5.2 corrigida; todas as `§` conferidas na auto-revisão |
| 7 | — | o roteiro usava o Painel antigo (que trunca) como oráculo | lido | §10.5 passo 1: conferência no banco como oráculo e a regra de quando a diferença é a correção |
| 8 | — | a contagem do Hoje não tem teto e a fila de destino tem | lido | §8.9: aviso *"Mostrando N de M"* no molde da casa, com o custo dos dois caminhos; dívida 317; fechado pelo dono como D33 (§13.2) |
| 9 | — | o Resultado fazia duas chamadas contra a D3 "uma por módulo" | lido | D3 lida como "cada bloco lê uma resposta" (§2, sem reabrir a B); `totais_do_painel` chama `gasto_por_setor` por dentro (§5.7, §6.2, §6.4) |
| 10 | — | `resumo_de_contas` ignora o mês ativo sem regra escrita | lido | §6.0a: quem segue o mês, quem é de hoje, e como a tela sinaliza (marca `HOJE`, a frente do tempo atravessa sem mexer) |

**Re-auditoria do Codex sobre a revisão 2** (commit `b0631b7`, 27/09): cinco achados, as
citações conferidas pelo orquestrador e de novo no documento e no código antes do conserto.
Nenhum refutado.

| # | Gravidade | Achado | Conferência | Conserto |
|---|---|---|---|---|
| R1 | importante | `faturamento.horas_a_faturar` exigia `faturar` e a D32 diz "régua do `ver`, mesmo sem verbo de ação": duas leituras incompatíveis | lido: a aba só lê horas pela RPC `horas_a_faturar` (`FaturamentoPage.tsx:105`), que exige `faturar` (`0071:1389-1391`); e as cobranças delegam a `contratos` (`0071:157-164`) | §5.4: a leitura da D32 — o `ver` que conta é o da **fila de destino** —, com as **duas** exceções nomeadas (horas e cobranças) e os outros dezesseis conferidos um a um; D32 anotada na §2.1 sem ser reaberta; pura `itemAoAlcance` em §10.1 |
| R2 | importante | cartão e conciliação levavam só a âncoras, sem filtro | lido: `CartaoDeCredito.tsx:58` desenha todo cartão ativo; `PainelDeConciliacao` já aceita `contaId` (`:89`, `:105`) e a `ContasPage` passa `null` (`:389`) | §8.9: parâmetros `cartoes=vencida\|7dias` e `conciliacao=abertas`; §6.10: os itens de cartão contam **cartões** pela regra de `faturaAPagar`, como a tela; §6.3: `conciliacoes_abertas` no resumo; casos em §10.2 |
| R3 | importante | o aviso "Mostrando N de M" era exigido nos seis destinos e só um tinha prova | lido | §8.9: as seis listas nomeadas com o arquivo de cada uma, em `destinosDoHoje.ts`; §10.1: teste-armadilha que lê as seis telas como TEXTO, com âncoras positivas e prova por mutação — sem teste de browser novo |
| R4 | menor | a T5 e um caso PGlite ainda diziam "dois recortes" para o "a faturar", que tem três | lido | §10.2 e §10.7 alinhados (`mes`, `anteriores`, `ate_fim_do_mes_corrente`); "dois recortes" da comparação virou "dois períodos da §6.1", para não confundir |
| R5 | menor | nada provava que o Resultado não chama `gasto_por_setor` à parte | lido | §10.3: o registro de rotas da fumaça afirma **zero** chamadas a `gasto_por_setor` e **uma** a `totais_do_painel` com o gasto por setor desenhado (âncora) |

### 14.2 Spec × B2 e spec × Escala 1

**Spec × B2** (a B2 é referência, não contrato):

| Na B2 | Nesta spec | Por quê |
|---|---|---|
| Comparação com o mês anterior inteiro | mesmo período, com o recorte no rótulo | brief (mercado); §6.1 |
| "17 lançamentos a conciliar" | contas com conciliação aberta | não existe tabela de linhas de extrato (§6.10) |
| Sem "a receber vencendo em 7 dias" e sem "fatura vencida" | os dois entram | a tabela da D4 pede "a pagar e a receber" e "fatura de cartão a pagar" |
| Horas a faturar a R$ 180/h | valor configurado ou nenhum | número inventado não entra (D17) |
| Consultor com número-chave (o 1º número da frase) | sem número-chave | o insight é texto livre; extrair número de frase é frágil. O resumo recolhido é a própria frase |
| Rótulo `2.3/2.4` no Resultado | `2.3` | o mapa corrigiu o `2.4` em 15/09 |
| "Em jogo" somado por trilha | só por item | D16 |
| Mola em `linear()` CSS | mola do `motion` | a animação é em JS; o `linear()` era do protótipo sem framework |
| Botões "simular" | fora | controle de protótipo |

**Spec × Escala 1** (o desenho auditado que esta fase reaproveita):

| Na Escala 1 | Nesta spec | Por quê |
|---|---|---|
| Migration `0065` | `0073` (e a Escala vai para `0074`+) | a última aplicada é a `0071` |
| Espaço alheio devolve zero | `42501` | a guarda de verbo da `0071` já levanta; zero viraria "R$ 0,00" pintado (§7.2.2) |
| Sem verbo nas funções | `ver_dre_analises` / `ver_orcamento` cobrados; partes gateadas em `totais_do_painel` | a Hierarquia (22–24/09) veio depois e fez a régua chegar ao banco |
| Somas sem `transferencia_id is null` | com a perna | a coluna nasceu na `0067`, depois do desenho; o filtro padrão das telas já exclui (`filtroTransacoes.ts:85`) |
| Projeção por `valor` | por `saldo_do_titulo` | a `0067` mudou a regra (`agregacao.ts:302-306`) |
| `p_hoje` vindo da tela | `hoje_no_espaco` no servidor | a `0064` trouxe o fuso da empresa, e `titulos_por_faixa` já o usa: o Painel tem de concordar com a tela de Contas |
| `totais_do_painel` sem `hoje`, `quantidade` e `comparacao` | com os três | a barra de status e a linha de variação precisam deles |
| O Painel chamando `gasto_por_setor` direto | chamada por dentro de `totais_do_painel` (parte `por_setor`); a função continua pública para a `HierarquiaPage` | cada bloco lê uma resposta (D3, §5.7) |
