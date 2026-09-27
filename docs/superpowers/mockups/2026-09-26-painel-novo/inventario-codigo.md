# Inventário de código — o que cada módulo já tem para alimentar o Painel (26/09)

Levantado por subagente Explore (sonnet), somente leitura, no worktree `contas` (= master `4ebb1ca`).
Condensado pelo orquestrador. "não confirmado" = indício forte, sem leitura linha a linha.
BANCO = agregação no Postgres (segura); CLIENTE = soma/contagem no navegador sobre lista
(risco do corte silencioso de 1.000 linhas do PostgREST).

## O Painel hoje (`app/src/features/empresa/pages/PainelPage.tsx`)

Período global: mês ativo (`useMesAtivo`, `mesAtivoContexto.ts`; `PainelPage.tsx:90`).
Bloco escondido não monta consulta (componentes próprios por verbo, docblock `PainelPage.tsx:75-88`).

| Bloco | Onde | Verbo |
|---|---|---|
| Hero: saldo do mês, entradas, saídas | `PainelPage.tsx:170-235` | nenhum (sempre) |
| Projeção fim do mês | `painel/blocosDeCaixa.tsx:39-65` | ver_contas |
| Acumulado do ano | `painel/blocosDeTendencia.tsx:19-63` | ver_dre_analises |
| Rio 6 meses (+ ponto projetado com ver_contas) | `blocosDeTendencia.tsx:129-170` | ver_dre_analises |
| Mini-DRE (2.3), cartão inteiro é link p/ DRE | `paineis/MiniDre.tsx` | ver_dre_analises |
| Orçado × realizado (2.6), link p/ Orçamento | `paineis/OrcadoCompacto.tsx` | ver_orcamento |
| Gasto por setor (2.4), link p/ DRE | `paineis/GastoPorSetor.tsx` | ver_dre_analises |
| Link solto "Ver a leitura do mês" → Análises | `PainelPage.tsx:297-304` | ver_dre_analises |
| Agenda de vencimentos | `blocosDeCaixa.tsx:68-82` | ver_contas |
| Consultor (1 insight do dia) | `painel/BlocoDoConsultor.tsx` | usar_consultor |
| Fita de caixa (13.1, até 40 lançamentos) | `graficos/FitaCaixa.tsx` | ver_dre_analises |

🔴 Agenda/Projeção/Rio usam `useTitulosEmAberto` (lista linha a linha) + agregação CLIENTE
(`lib/agregacao.ts`), não as RPCs de banco que Contas já usa — o Painel não herdou a lição
de `ContasPage.tsx:83-87`.

## Por módulo

**Lançamentos** (sem verbo). Contagem do mês = CLIENTE. Nenhum sinal de pendência de qualidade
(sem categoria/conta).

**Contas** (ver_contas). Prontos e BANCO: `titulos_por_faixa` (`services/financeiro.ts:26-30`,
`useTitulosPorFaixa`), `posicao_de_caixa` (`financeiro.ts:20-24`, `usePosicaoDeCaixa`),
`projecao_de_caixa` 13 semanas (`financeiro.ts:33-37`, `useProjecaoDeCaixa`) — os dois últimos
NÃO usados no Painel. Conciliação aberta: só por conta (`useConciliacoes(contaId)`), sem visão
da empresa. Fatura de cartão a pagar: lista (`useFaturasDeCartao`), CLIENTE. Micro 12.1-12.5.

**Comercial** (ver_comercial). Funil por estágio = CLIENTE (`useOportunidades` +
`agruparPorEstagio`, `lib/comercial.ts:65`); oportunidades abertas (`oportunidadeAberta`,
`lib/comercial.ts:49`); clientes (`useClientes`); cliente sem documento (campo `tem_documento`).
Nenhuma agregação de banco. Micro 4.1-4.7, 5.5.

**Vendas** (ver_vendas; ação aprovar_desconto). Pedidos por status = CLIENTE (`usePedidos`,
status rascunho/aprovado/cancelado, `lib/vendas.ts:17`). "Aguardando aprovação" NÃO existe como
status nem função pura (seria rascunho com desconto acima da alçada) — não confirmado.
Comissões: RPC `comissoes_do_espaco` BANCO (`services/comissoes.ts:42`). Micro 5.1, 5.3, 5.6.

**Contratos** (ver_contratos; ação gerir_contratos). "A vencer" (D-90 por `aviso_dias`) =
CLIENTE via `situacaoDoContrato` (`lib/contratos.ts:65-94`) sobre `useContratos`; sem RPC
agregada (o mapa registra: `docs/MAPA-DE-PROCESSOS.md:73`, 9.3 🟡 "falta fila com responsável e
ação"). Em análise (6.2): filtro CLIENTE, sem contagem. Aditivos/cobranças só por contrato.

**Faturamento** (ver_faturamento; ações faturar, creditar_fatura). Cobranças faturáveis no
período (`useCobrancasFaturaveis`) e faturas do período (`useFaturasDoPeriodo`) = listas, CLIENTE.
`horas_a_faturar` = BANCO (RPC, `0071:1357`/`0064:2637`, hook `useHorasAFaturar` em
`useSuporte.ts:69-71`, já usado em Faturamento) — melhor candidato pronto para a faixa de ação.
Sem contagem de "faturas emitidas não pagas" nem "cobranças vencidas não faturadas". Micro 10.2, 8.6.

**Fiscal** (parametrizar_fiscal é ver+agir). Só configuração (vigências, prévia fiscal). NÃO existe
nota fiscal no banco — "notas a emitir" não existe; 11.4/11.6 fechados por decisão do dono
(certificado digital, credencial por município). Sem sinal de ação.

**Suporte** (ver_suporte; ações atender_chamados, gerir_suporte). Fila com SLA calculado no BANCO
(view `chamados_com_sla`, `0064:1798-1806`; `estado_de_sla` `0064:775`), escopo confirmado
(`chamados_select`, `0071:347-355`), `useFilaDeChamados` com refetch 60 s. Contagem de estourados
/em risco = CLIENTE (fila pequena). `periodos_a_fechar` e `consumo_de_horas` = BANCO mas só por
contrato. Área mais pronta para a faixa de ação. Micro 8.2, 8.3, 8.6.

**DRE/Análises** (ver_dre_analises). Resultado do mês, por setor, por categoria, série de N meses
= tudo CLIENTE sobre `useTransacoes`. Paginação/trava contra 1.000 linhas não confirmada.

**Orçamento** (ver_orcamento). Orçado × realizado = CLIENTE (`agregarOrcadoPorCentro`). Projetos
sem módulo/verbo/rota própria confirmada; sem custo real de horas (7.7 🟡).

**Metas** — NÃO é módulo da Empresa (tabela `metas` é do app Pessoal; metas de receita da Empresa
vivem em `orcamentos`, `0071:359-361`). Não está na nav (`itensDeNavegacao.ts:140-153`).

**Consultor** (usar_consultor). Insight do dia = detecção CLIENTE só sobre domínio
pessoal/orçamento/metas; NÃO conhece Contas/Suporte/Vendas/Contratos/Faturamento.

## Lacunas (o que precisaria de backend novo = migration)

| Área | Falta |
|---|---|
| Contas | visão da empresa de "conciliação aberta"; o Painel trocar CLIENTE pelas RPCs prontas (sem migration) |
| Comercial | agregação de banco do funil (opcional, volume baixo) |
| Vendas | "pedido aguardando aprovação" (função pura no mínimo; contagem no banco se crescer) |
| Contratos | RPC "a vencer em N dias" e contagem "em análise" (9.3 já é dívida no mapa) |
| Faturamento | contagem/soma de cobranças vencidas não faturadas; faturas emitidas não pagas |
| Suporte | contagem por estado de SLA; `periodos_a_fechar` da empresa inteira (hoje só por contrato) |
| DRE/Análises | tudo CLIENTE sobre transações — auditar o teto de 1.000 linhas antes de decidir |
| Consultor | detecções novas para os módulos B2B |
| Fiscal | nada — escopo fechado pelo dono |
