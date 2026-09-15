-- supabase/migrations/rollback/0060_down.sql
-- ============================================================================
-- ROLLBACK DA 0060 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Derruba as TRES tabelas da fase Faturamento (`fatura_creditos`,
-- `fatura_itens` e `faturas`), a coluna nova em `pedido_parcelas` e as funcoes
-- da fase.
--
-- ATENCAO -- ELE E DESTRUTIVO E NAO TEM TESTE. Nenhum arquivo de rollback tem
-- teste neste repo (divida 69, corte do dono em 03/09). Toda fatura emitida,
-- todo item e toda nota de credito somem, e nao ha copia em lugar nenhum. So
-- rode isto se a fase tiver sido revertida junto e o dono tiver dito, naquela
-- conversa, que os dados podem ir.
--
--  E O PASSO 2 DESTROI DADO ALEM DAS TABELAS DESTA FASE: a informacao de
-- QUAIS PARCELAS DE PEDIDO FORAM SUBSTITUIDAS POR FATURA (D3, 8.5) mora na
-- coluna `pedido_parcelas.substituida_por_fatura_id`, e ela cai aqui. Um
-- rollback desta fase e IRREVERSIVEL DESTE LADO: reaplicar a 0060 recria a
-- coluna VAZIA, e as parcelas afetadas voltam a ser lidas como "recebivel
-- removido" -- que e outro fato, e o rotulo passa a mentir de novo.
--
--  E O `update` DO BLOCO J2 NAO SE DESFAZ AQUI. Tirar `faturar` e
-- `creditar_fatura` dos cargos nivel 1 protegidos exigiria saber QUEM OS TINHA
-- ANTES, e ninguem guardou. Os dois verbos ficam nos cargos; sem as funcoes
-- desta fase eles nao tem ponto de aplicacao, exatamente como `gerir_contratos`
-- ficaria depois do 0057_down.sql.
--
-- ELE TAMBEM NAO DESFAZ:
--  - o `alter default privileges` (Bloco 0 da 0055): esta fase nao o tocou;
--  - os DOIS VALORES DE ENUM da 0059 -- o Postgres NAO TEM
--    `alter type ... drop value`. Ver `0059_down.sql`;
--  - nada da 0057 nem da 0058: esta fase nao criou nenhuma das duas.
--
-- A ORDEM DAS QUEDAS IMPORTA, E NAO E GOSTO:
--  - o `drop column` de `pedido_parcelas` vem ANTES dos `drop table`, porque a
--    coluna tem FK COMPOSTA para `faturas (espaco_id, id)` e derrubar a tabela
--    primeiro bate na constraint;
--  - `fatura_creditos` e `fatura_itens` antes de `faturas` (FK cascade);
--  - e `fatura_emitida_por_mim` DEPOIS DAS TABELAS: `fatura_itens_select`
--    DEPENDE dela, e o Postgres recusa o `drop function` enquanto a policy
--    existir. Derrubada a tabela, a policy vai junto.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase). ASCII puro.
-- ============================================================================

--  0. AS QUATRO RPCs E A AUXILIAR QUE ELAS CHAMAM, NESTA ORDEM: as chamadoras
--    antes da chamada. `montar_linhas_de_fatura` vem por ULTIMO das cinco --
--    `emitir_fatura` e `previa_de_fatura` dependem dela, e derrubar a auxiliar
--    primeiro deixaria as duas apontando para uma funcao inexistente.
--     A ASSINATURA VAI COMPLETA EM CADA LINHA, e isso nao e zelo: a de SEIS
--    tipos de `emitir_fatura` (sem `p_contrato_origem`) e a de TRES de
--    `emitir_credito_de_fatura` (sem `p_titulo`) AINDA COMPILAM -- um `drop`
--    pela assinatura errada nao acha nada, sai em silencio com `if exists`, e
--    deixa a funcao viva.
drop function if exists public.previa_de_fatura(uuid, uuid[], jsonb, date);
drop function if exists public.emitir_credito_de_fatura(uuid, uuid, numeric, text);
drop function if exists public.cancelar_fatura(uuid, text);
drop function if exists public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid);
drop function if exists public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date);

-- 1. A auxiliar de alcada. Nenhuma policy depende dela.
drop function if exists public.posso_no_setor(uuid, uuid, public.permissao_cargo);

-- 2. A COLUNA, ANTES DAS TABELAS -- ela tem FK para `faturas`. E ELA DESTROI
--    DADO: ver o cabecalho.
alter table public.pedido_parcelas drop column if exists substituida_por_fatura_id;

-- 3 a 5. As tres tabelas, filha antes de pai.
--  E `fatura_tributos` (0062) CAI ANTES DE TODAS ELAS, PELO MESMO MOTIVO
-- ELEVADO MAIS UMA VEZ: ela tem FK COMPOSTA `on delete CASCADE` para
-- `faturas (espaco_id, id)` (`fatura_tributos_fatura_fkey`), e o Postgres
-- RECUSA derrubar tabela referenciada por FK de outra tabela, qualquer que seja
-- o `on delete`. Sem esta linha este arquivo passou a MENTIR no instante em que
-- a 0062 aplicou. Para reverter SO a fase Fiscal, use `0062_down.sql`.
-- 0064 (Suporte) aponta FK para esta tabela. Sem estas linhas o drop abaixo
-- falha enquanto a 0064 estiver aplicada. A 0064_down e a porta certa; estas
-- linhas sao a rede para quem rodar este down sozinho.
--  A VIEW E AS FUNCOES QUE DEPENDEM DO TIPO-LINHA VEM ANTES (2BP01): a view
-- `chamados_com_sla` le `chamados`; `status_efetivo_do_chamado` recebe
-- `public.chamados`; `chamado_para_escrita` e `apontamento_para_escrita`
-- devolvem o tipo-linha das tabelas.
drop view if exists public.chamados_com_sla;
drop function if exists public.status_efetivo_do_chamado(public.chamados);
drop function if exists public.chamado_para_escrita(uuid, public.permissao_cargo);
drop function if exists public.apontamento_para_escrita(uuid);
drop table if exists public.contrato_fechamento_eventos;
drop table if exists public.contrato_saldo_consumos;
drop table if exists public.apontamentos;
drop table if exists public.contrato_fechamentos_horas;
drop table if exists public.chamado_interacoes;
drop table if exists public.chamados;
drop table if exists public.cliente_contatos;
drop table if exists public.fatura_tributos;
drop table if exists public.fatura_creditos;
drop table if exists public.fatura_itens;
drop table if exists public.faturas;

-- 6. A AUXILIAR DA POLICY, DEPOIS DAS TABELAS. Ver o cabecalho.
drop function if exists public.fatura_emitida_por_mim(uuid, uuid);
