-- 0066_verbos_financeiros.sql
--
-- DOIS VERBOS, DUAS INSTRUCOES, NADA MAIS.
--
-- `baixar_titulo`  -- registrar e estornar baixa de titulo (12.1 e 12.3)
-- `conciliar_banco` -- importar extrato e conciliar (12.4)
--
-- POR QUE ESTE ARQUIVO E SO ISTO: 55P04. Um valor novo de enum NAO e
-- utilizavel na mesma transacao que o cria -- nem por `comment on`, nem por
-- grant, nem por corpo de funcao que o mencione. A 0067 concede os dois ao
-- cargo nivel 1; aqui eles so passam a existir.

alter type public.permissao_cargo add value if not exists 'baixar_titulo';

alter type public.permissao_cargo add value if not exists 'conciliar_banco';
