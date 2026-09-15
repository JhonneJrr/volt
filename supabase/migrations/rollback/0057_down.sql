-- supabase/migrations/rollback/0057_down.sql
-- ============================================================================
-- ROLLBACK DA 0057 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Derruba as DUAS tabelas da fase 1 de Contratos (`contrato_assinaturas` e
-- `contratos`), as SETE funcoes (o gatilho `trg_contrato_congelado` cai junto
-- com a tabela em que vive) e o tipo `status_contrato`.
--
-- E DESTRUTIVO: todo contrato, toda trilha de analise e aprovacao, todo
-- registro de assinatura e todo desfecho somem, e nao ha copia em lugar nenhum.
-- So rode isto se a fase tiver sido revertida junto e o dono tiver dito,
-- naquela conversa, que os dados podem ir.
--
-- ATENCAO -- ELE NAO REMOVE O VALOR 'gerir_contratos' DO ENUM
-- `permissao_cargo`, E NAO E ESQUECIMENTO: o Postgres NAO TEM
-- `alter type ... drop value`. O verbo fica no enum, fica nos cargos
-- protegidos que o backfill da 0057 tocou e fica na lista `PERMISSOES` do app.
-- A consequencia pratica e um verbo sem ponto de aplicacao -- o que deixa
-- `app/tests/permissoes.spec.ts` vermelho ate alguem declarar a excecao ou
-- reaplicar a fase. Nao ha saida melhor, e por isso ela esta escrita aqui.
--
-- ELE TAMBEM NAO DESFAZ:
--  - o `alter default privileges` (Bloco 0 da 0055): esta fase nao o tocou;
--  - os PEDIDOS que geraram contrato. `pedidos` nao tem coluna nenhuma desta
--    fase; o vinculo morava em `contratos.pedido_id` e cai com a tabela.
--
-- A ORDEM DAS QUEDAS IMPORTA: a filha antes do pai (a FK composta
-- `fk_assinatura_contrato` e `on delete cascade`), as funcoes depois das tabelas
-- (as cinco RPCs referenciam `public.contratos%rowtype` e
-- `public.pedidos%rowtype`), e o TIPO por ultimo, depois de a coluna `status`
-- que o usa ter sumido junto com a tabela.
--
-- ATENCAO: ESTE ARQUIVO NAO TEM TESTE. O corte de casos do teste de migration
-- foi ordem do dono em 03/09 (divida 69) e vale igual aqui. Nao suponha
-- cobertura.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase). ASCII puro.
-- ============================================================================

--  AS DUAS TABELAS DA FASE 2 CAEM PRIMEIRO, E ISTO NAO E ESCOPO ALHEIO: elas
-- tem FK COMPOSTA para `contratos (espaco_id, id)` (`fk_aditivo_contrato` e
-- `fk_cobranca_contrato`, 0058), entao o `drop table public.contratos` abaixo
-- BATE NA FK enquanto elas existirem. Sem estas duas linhas este arquivo passou
-- a MENTIR no instante em que a 0058 aplicou. Se a intencao for reverter SO a
-- fase 2, o arquivo certo e `0058_down.sql`, que preserva `contratos`.
--  E AS TRES DA FASE FATURAMENTO CAEM ANTES DE TODAS, PELO MESMO MOTIVO
-- ELEVADO: `fatura_itens` tem FK COMPOSTA `on delete RESTRICT` para
-- `contratos (espaco_id, id)` (`fk_item_contrato`) E para
-- `contrato_cobrancas (espaco_id, id)` (`fk_item_cobranca`) -- as duas da 0060
-- --, entao tanto o `drop table public.contratos` quanto o
-- `drop table public.contrato_cobrancas` BATEM NA CONSTRAINT enquanto elas
-- existirem. Sem estas linhas este arquivo passou a MENTIR no instante em que
-- a 0060 aplicou. Para reverter SO a fase Faturamento, use `0060_down.sql`.
--  O `drop column` de `pedido_parcelas` vem antes das tabelas: a coluna tem
-- FK para `faturas`.
alter table public.pedido_parcelas drop column if exists substituida_por_fatura_id;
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

drop table if exists public.contrato_cobrancas;
drop table if exists public.contrato_aditivos;

drop table if exists public.contrato_assinaturas;
drop table if exists public.contratos;

drop function if exists public.contrato_congelado();
drop function if exists public.posso_gerir_contrato(uuid, uuid);
drop function if exists public.criar_contrato_do_pedido(uuid);
drop function if exists public.analisar_contrato(uuid, boolean, text);
drop function if exists public.registrar_assinatura_de_contrato(uuid, text, text, text, timestamptz, text, text);
drop function if exists public.programar_encerramento(uuid, text, date, text);
drop function if exists public.encerrar_contrato(uuid, text, date, text);

drop type if exists public.status_contrato;
