# Risco de truncamento silencioso de listas — Volt (Meus Gastos + Volt Empresa)

Levantamento só-leitura, worktree `suporte` (HEAD `35bbef41cd02de0a4d037529378a6109075bc4e5`,
2026-09-15). Nenhum arquivo alterado, nenhum token usado, nenhuma suíte rodada.

## 1. O limite real

**Não medido — por instrução explícita de não usar token.** O único jeito de
inferir o `db-max-rows` sem escrever nada seria pedir mais linhas do que
existem contra o Supabase de produção (`ngqebrprfnxbkrcbptns`, citado no
`CLAUDE.md` do projeto) ou ler o cabeçalho `Content-Range` de uma resposta —
as duas formas exigem uma chamada autenticada contra a API viva, que a tarefa
proibiu.

Não há override local: não existe `supabase/config.toml` no repo (nenhum
`find -path "*supabase/config.toml*"` encontrou nada) e nenhuma ocorrência de
`db-max-rows`/`db_max_rows` em código ou docs. **Sigo com o valor padrão
documentado do Supabase: 1000 linhas por resposta REST**, é o que qualquer
`.select()` sem `.range()`/`.limit()` devolve quando a tabela tem mais que
isso — sem erro, sem aviso, só as primeiras 1000 (ou o que a ordenação
implícita do Postgres entregar, se a query não tiver `.order()`).

## 2 e 4. Inventário — nenhum `.range()` no repo

Busquei `.range(` em `app/src/lib/services/*.ts`: **zero ocorrências**. Busquei
também por "carregar mais" / `onLoadMore` / paginação em `app/src`: **zero**
fora de trechos de animação (`Mar.tsx`, `OndasAgua.tsx`, `index.css`) que não
têm relação com dado. Existe **um** `.limit(1)` no repo inteiro
(`conversas.ts:13`, para pegar "a conversa mais recente" com `.maybeSingle()`
— não é paginação, é um top-1) e **um** `count: 'exact', head: true`
(`hierarquia.ts:182`, contagem de uso de um setor antes de apagar — não
devolve linhas, não é afetado pelo truncamento). **Não há padrão de
paginação, cursor ou ordenação estável reusável no repositório hoje** — a
fase de paginação parte do zero.

### Tabela ALTO risco — cresce sem teto com o uso

| Arquivo:linha | Tabela/view | Filtro natural | Consumidor | Observação |
|---|---|---|---|---|
| `services/transacoes.ts:16-19` `listarTransacoes` | `transacoes` | `espaco_id` + filtro variável (`aplicarFiltroTransacoes`) | `hooks/useTransacoes.ts` → `GastosPage.tsx`, `CarteiraPage.tsx`, `PainelPage.tsx`, `DrePage.tsx`, `PendenciasPage.tsx` | **O pior caso do repo.** Quando chamada com `{ tipo, efetivada: false }` (contas a pagar/receber, `PainelPage.tsx:105-106` e `PendenciasPage.tsx`) **não tem filtro de período nenhum** — só cresce. Quando chamada com `dataInicio/dataFim` (DRE, mês) tem teto por período, mas o período pode ser um ano inteiro (`acumuladoAno`, `PainelPage.tsx:111`). |
| `services/faturamento.ts:154-161` `listarFaturasDoCliente` | `faturas` | `cliente_id`, sem período | tela de faturas do cliente | Cliente antigo com muitas faturas ao longo dos anos não tem teto. |
| `services/faturamento.ts:171-177` `listarFaturasDoPeriodo` | `contrato_cobrancas`+`faturas` (embed) | `vencimento` entre `de`/`ate` | `FaturamentoPage.tsx` | Tem período, mas nada impede escolher um período largo. |
| `services/faturamento.ts:253-266` `listarCobrancasFaturaveis` | `contrato_cobrancas` | `espaco_id` + `cancelada_em/faturada_em is null` + período | fluxo de emissão de fatura | Idem — período largo esvazia a proteção. |
| `services/suporte.ts:130-141` `listarFila` | `chamados_com_sla` (view) | `espaco_id` + filtros de status/setor/prioridade opcionais | `hooks/useSuporte.ts` → fila de chamados | **Sem filtro de período nem paginação** — fila cresce com o volume de chamados do espaço. |
| `services/pedidos.ts:159-166` `listarPedidos` | `pedidos` | só `espaco_id` | `hooks/useVendas.ts` → `PedidosDoEspaco.tsx` | **Sem período** — todo pedido desde o início do espaço. |
| `services/aportes.ts:7-15` `listarAportes` | `aportes` | `espaco_id` (+ `meta_id` opcional) | `hooks/useAportes.ts` → `AnalisesPage.tsx` | Sem `meta_id`, é toda a história de aportes do espaço, sem período. |
| `services/mensagens.ts:7-14` `listarMensagens` | `mensagens` | `conversa_id` | `useConsultor.ts` (chat com o consultor IA) | Bounded por conversa, mas uma conversa longa com o consultor IA pode crescer sem teto natural — é o "interações" da conversa, não do chamado. |
| `services/suporte.ts:149-157` `listarInteracoes` | histórico do chamado | `chamado_id` | ficha do chamado | Nomeado "interações" (categoria alto do pedido), mas na prática bounded por UM chamado — risco baixo na prática, listado aqui só pela classificação por tabela. |
| `services/suporte.ts:159-167` `listarApontamentos` | apontamentos de horas | `chamado_id` | ficha do chamado | Mesma ressalva: bounded por chamado, não é uma lista global de apontamentos do espaço. |

### Tabela MÉDIO risco — cresce devagar

| Arquivo:linha | Tabela | Filtro natural | Consumidor |
|---|---|---|---|
| `services/clientes.ts:101-108` `listarClientes` | `clientes` | `espaco_id`, sem período | `hooks` → tela de clientes |
| `services/contratos.ts:193-199` `listarContratos` | `contratos` | `espaco_id` + filtro de situação | tela de contratos |
| `services/projetos.ts:57-63` `listarProjetos` | `projetos` | `espaco_id` | tela de projetos |
| `services/oportunidades.ts:62-68` `listarOportunidades` | `oportunidades` | `espaco_id` | funil comercial |
| `services/espacos.ts:96-102` (membros) | `membros_espaco` (raw select) | `espaco_id` | gestão de pessoas |
| `services/metas.ts:7-14` `listarMetas` | `metas` | `espaco_id` (+ `mesReferencia` opcional) | `AnalisesPage.tsx` |
| `services/orcamentos.ts:12-19` `listarOrcamentos` | `orcamentos` | `espaco_id` (+ `mesReferencia` opcional) | orçamento |
| `services/ativos.ts:6-8` `listarAtivos` | `ativos` (carteira de investimentos) | sem filtro visível | `CarteiraPage.tsx` |
| `services/suporte.ts:283-292` `listarFechamentos` | fechamentos de SLA | `contrato_id` | ficha de contrato de suporte |

### Tabela BAIXO risco — teto natural

| Arquivo:linha | Tabela | Filtro natural |
|---|---|---|
| `services/hierarquia.ts:76-83` (setores) | `setores` | `espaco_id` — poucos setores por empresa |
| `services/hierarquia.ts:224-231` (cargos) | `cargos` | `espaco_id` — poucos cargos |
| `services/categorias.ts:7-14` `listarCategorias` | `categorias` | `espaco_id` — dezenas, não milhares |
| `services/fiscal.ts:141-146` (parâmetros fiscais) | `parametros_fiscais` | `espaco_id` + histórico de vigências — pequeno |
| `services/fiscal.ts:118-123` (tributos) | `fatura_tributos` | `fatura_id` — bounded por 1 fatura |
| `services/faturamento.ts:276-284` `listarItensDaFatura` | `fatura_itens` | `fatura_id` — bounded por 1 fatura |
| `services/faturamento.ts:289-297` `listarCreditosDaFatura` | `fatura_creditos` | `fatura_id` — bounded |
| `services/contratos.ts:295-301` (assinaturas) | `contrato_assinaturas` | `contrato_id` — poucas partes |
| `services/contratos.ts:377-385` (aditivos) | `contrato_aditivos` | `contrato_id` — poucos aditivos |
| `services/contratos.ts:395-402` (títulos do contrato) | `contrato_cobrancas` | `contrato_id` — bounded pela duração do contrato |
| `services/comissoes.ts:92-99` (percentuais) | `comissao_percentuais` | `espaco_id` — poucos membros com comissão |
| `services/suporte.ts:295-303` (eventos) | eventos de fechamento | `fechamento_id` — bounded |
| `services/suporte.ts:333-341` (calendários/políticas SLA) | `calendarios_sla`/`politicas_sla` | `espaco_id` — poucos por empresa |
| `services/clientes.ts:241-247` (contatos) | `cliente_contatos` | `cliente_id` — poucos contatos |
| `services/consultorInsights.ts:18-25` | `consultor_insights` | `gte(mostrado_dia, desde)` — período curto |

## 3. Onde a soma no CLIENTE vira número errado

Estes são os pontos que transformam "lista cortada" em "número errado na
tela" — todos fazem `.reduce()`/soma em JS sobre uma lista que veio de uma
das leituras ALTO acima:

1. **`PendenciasPage.tsx`** — "A pagar"/"A receber" e as faixas de vencimento
   (`somarCentavos`, linha 98-99, e `totalGeral`, linha 366) somam o
   resultado de `useTransacoes({ tipo, efetivada: false })`
   (`PainelPage.tsx:105-106` reusa a mesma query) — a leitura **sem filtro de
   período** listada acima. É o pior caso: a lista que mais cresce, sem teto,
   alimentando diretamente os totalizadores de contas a pagar/receber.
2. **`PainelPage.tsx`** (Dashboard/Painel da Volt Empresa) — cinco queries de
   `useTransacoes` (linhas 103-111), incluindo `acumuladoAno` (ano inteiro) e
   `aPagar`/`aReceber` (sem período); o "Nível da água do Reservatório" e os
   totais do cabeçalho vêm delas. `GastoPorSetor.tsx:104-107` (`totalCent`) e
   `OrcadoCompacto.tsx:79-80` somam sobre a MESMA lista que o Painel já
   buscou (`itens` repassado como prop) — corte na origem propaga para os
   dois painéis.
3. **`DrePage.tsx:113`** — `useTransacoes({ dataInicio, dataFim })` alimenta a
   cascata da DRE. Tem filtro de período (mitigante), mas nenhum `.limit()` —
   um período com >1000 lançamentos sai errado sem aviso.
4. **`GastosPage.tsx:45-46`** (`somar`) — soma `Transacao.valor` de
   `basePeriodo` (linha 236, `totalPeriodo`) no app pessoal Meus Gastos — o
   número que o dono olha todo dia.
5. **`CarteiraPage.tsx:37-39`** (`somaPorTipo`) e **linha 152-158**
   (`saldoGeral`) — saldo geral da carteira pessoal, soma sobre lançamentos.
6. **`PedidosDoEspaco.tsx:143-149`** (`totalAprovadoCent`) — soma sobre
   `listarPedidos` (sem período) filtrado por `status === 'aprovado'` no
   cliente — total de pedidos aprovados da aba Comercial.
7. **`useAnalisesData.ts:184-188`** (`totalGuardadoMetas`) — soma sobre
   `listarAportes` (sem período quando não filtra por meta) — "total
   guardado" da tela Análises do app pessoal.

`DonutGastosPorCategoria.tsx` e `ComparativoCategorias.tsx` somam sobre dado
já agregado por essas mesmas telas — não são uma fonte nova de erro, herdam o
corte de quem os alimenta.

## 5. O que já é agregado no BANCO (seguro por isso)

Muito menos do que o esperado. `visaoDaHierarquia.ts`/`visaoDaDre.ts` **não**
chamam RPC nem view agregada — `DrePage.tsx` monta a DRE a partir de
`useTransacoes` cru (item 3 acima). As únicas leituras de lista que já vêm
prontas do banco via RPC (`supabase.rpc(...)`, portanto sem paginação REST e
sem risco de truncamento silencioso por `db-max-rows` nesta forma) são:

- `espacos.ts:32` `membros_do_espaco` (RPC `security definer`);
- `comissoes.ts:42` `comissoes_do_espaco`;
- `suporte.ts:277,306,325,401` (`consumo_de_horas`, `periodos_a_fechar`,
  `horas_a_faturar`, `previa_de_vencimentos`) — mas essas são
  contadores/prévias pontuais, não as listas grandes (fila de chamados,
  apontamentos por espaço);
- `faturamento.ts:404,449,465,496` e `fiscal.ts:190,269` — RPCs de
  escrita/prévia de UM registro, não listas.

**Nenhuma das telas de dinheiro grande (Painel, DRE, Pendências, fluxo de
caixa em `RioFluxo.tsx`, que consome os mesmos dados do Painel) está protegida
por agregação no banco** — todas somam lista crua no cliente. Isso contraria a
suposição do pedido; é o achado mais importante deste levantamento.

## Contagem de funções a mudar, por risco

- **Alto:** 10 funções de serviço (`listarTransacoes`, `listarFaturasDoCliente`,
  `listarFaturasDoPeriodo`, `listarCobrancasFaturaveis`, `listarFila`,
  `listarPedidos`, `listarAportes`, `listarMensagens`, `listarInteracoes`,
  `listarApontamentos`) — as duas últimas com risco prático menor (bounded por
  chamado), mas mesma família de tabela.
- **Médio:** 9 funções (`listarClientes`, `listarContratos`, `listarProjetos`,
  `listarOportunidades`, membros do espaço, `listarMetas`, `listarOrcamentos`,
  `listarAtivos`, `listarFechamentos`).
- **Baixo:** 15 funções (setores, cargos, categorias, parâmetros fiscais,
  tributos por fatura, itens/créditos de fatura, assinaturas/aditivos/títulos
  de contrato, percentuais de comissão, eventos de fechamento,
  calendários/políticas SLA, contatos de cliente, insights do consultor) — a
  spec de paginação provavelmente não precisa tocá-las.

Isso cobre **34 funções de leitura de lista** no total em
`app/src/lib/services/*.ts` (nenhuma usa `.limit()`/`.range()` hoje, exceto o
`.limit(1)` isolado de `conversas.ts`).
