-- ============================================================================
-- 0063 -- DOIS verbos novos em `permissao_cargo`, e SO isso.
--
-- ## Por que uma migration so para isto
-- O Postgres NAO permite USAR um valor de enum na MESMA transacao em que ele
-- foi acrescentado (erro 55P04). As policies, as RPCs e a concessao retroativa
-- que consomem estes dois verbos vivem na 0064. NAO ACRESCENTE NADA A ESTE
-- ARQUIVO: qualquer policy, funcao, `update` de cargo ou ate um `comment on`
-- que MENCIONE os dois nomes aqui quebra a aplicacao. Molde literal de
-- 0061_verbos_fiscais.sql, 0059, 0056, 0053 e 0042.
--
-- ## Os dois verbos (fase Suporte, setor 8 do mapa)
--   * `atender_chamados` -- abrir, responder, escalonar, atribuir, resolver,
--     homologar, reabrir chamado e apontar horas, NO SETOR DO CHAMADO; e criar
--     o contato solicitante na abertura. Pontos de aplicacao: as RPCs do ciclo
--     e `apontar`, na 0064.
--   * `gerir_suporte` -- calendarios, feriados, politicas de SLA, valor da hora
--     avulsa, cancelar chamado e (junto de `gerir_contratos`) reabrir fechamento
--     de horas. Pontos de aplicacao: as RPCs de configuracao, `cancelar_chamado`
--     e `reabrir_fechamento`, na 0064.
--
-- ATENCAO -- REAPLICAR A 0062 SOZINHA NUM BANCO QUE JA TEM ESTA MIGRATION
-- DERRUBA A TRANSACAO: a assercao 3 daquela migration afirma QUINZE valores, e
-- com este arquivo sao DEZESSETE. NAO "conserte" o numero la. Por isso o caso
-- 24 e a sonda R1 de migration-0062.spec.ts passam a fixar a epoca 62 (T6).
--
-- ORDEM DE APLICACAO -- transacao PROPRIA, ANTES da 0064.
-- Idempotente (`if not exists`). PG 17.6; provado no PGlite via
-- app/tests/migration-0064.spec.ts e app/tests/permissoes.spec.ts.
-- ============================================================================

alter type public.permissao_cargo add value if not exists 'atender_chamados';

alter type public.permissao_cargo add value if not exists 'gerir_suporte';
