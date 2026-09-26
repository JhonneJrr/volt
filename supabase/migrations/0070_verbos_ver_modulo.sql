-- 0070_verbos_ver_modulo.sql
--
-- OITO VERBOS, OITO INSTRUCOES, NADA MAIS.
--
-- `ver_contas`       -- Contas: saldos, titulos, conciliacao, fornecedores
-- `ver_orcamento`    -- Orcamento: tetos de gasto e metas de receita
-- `ver_dre_analises` -- DRE e Analises
-- `ver_comercial`    -- Comercial: clientes e oportunidades
-- `ver_vendas`       -- Vendas: pedidos
-- `ver_contratos`    -- Contratos
-- `ver_faturamento`  -- Faturamento: faturas e notas de credito
-- `ver_suporte`      -- Suporte: chamados
--
-- POR QUE ESTE ARQUIVO E SO ISTO: 55P04. Um valor novo de enum NAO e utilizavel
-- na mesma transacao que o cria -- nem por `comment on`, nem por grant, nem por
-- corpo de funcao que o mencione. A 0071 escreve as policies, as views, as RPCs
-- e concede os oito a TODO cargo existente; aqui eles so passam a existir.
--
-- A ORDEM IMPORTA: `app/tests/permissoes.spec.ts:98-100` compara `PERMISSOES`
-- (app/src/lib/permissoes.ts) com a lista lida destes `alter type`, exigindo
-- igualdade de ORDEM e de TAMANHO.

alter type public.permissao_cargo add value if not exists 'ver_contas';

alter type public.permissao_cargo add value if not exists 'ver_orcamento';

alter type public.permissao_cargo add value if not exists 'ver_dre_analises';

alter type public.permissao_cargo add value if not exists 'ver_comercial';

alter type public.permissao_cargo add value if not exists 'ver_vendas';

alter type public.permissao_cargo add value if not exists 'ver_contratos';

alter type public.permissao_cargo add value if not exists 'ver_faturamento';

alter type public.permissao_cargo add value if not exists 'ver_suporte';
