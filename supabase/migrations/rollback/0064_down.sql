-- ============================================================================
-- 0064_down -- desfaz a 0064. RODA ANTES DA 0062_down, NUNCA DEPOIS.
--
-- NAO devolve verbo nenhum dos cargos (verbo inerte nao faz mal) e NAO remove
-- os valores do enum (0063_down e no-op). NAO apaga `contratos.sla_horas`
-- (nunca foi tocada). APAGA as politicas migradas junto com as tabelas.
-- ============================================================================

-- === DOWN-T6 (a T6 escreve aqui: as cinco funcoes voltam ao corpo COPIADO da 0062/0058) ===

-- === DOWN-T5 (a T5 escreve aqui) ===

-- === DOWN-T4 (a T4 escreve aqui) ===

-- === DOWN-T3 ===
drop trigger if exists trg_semear_suporte_do_espaco on public.espacos;
drop function if exists public.gatilho_semear_suporte();
drop function if exists public.semear_suporte_do_espaco(uuid);

--  AS DUAS LISTAS DE `contratos` VOLTAM A 15/14 -- ANTES de derrubar as colunas.
revoke insert, update on table public.contratos from authenticated;
grant insert (espaco_id, cliente_id, setor_id, titulo, objeto,
              status, valor_periodo, periodicidade, dia_vencimento,
              data_inicio, data_fim, renovacao_automatica, aviso_dias,
              sla_horas, indice_reajuste)
  on table public.contratos to authenticated;
grant update (cliente_id, setor_id, titulo, objeto, status, valor_periodo,
              periodicidade, dia_vencimento, data_inicio, data_fim,
              renovacao_automatica, aviso_dias, sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

alter table public.contratos drop constraint if exists fk_contrato_politica_sla;
alter table public.contratos drop constraint if exists contratos_pacote_coerente;
alter table public.contratos drop constraint if exists contratos_valor_hora_faixa;
alter table public.contratos drop constraint if exists contratos_validade_faixa;
alter table public.contratos drop constraint if exists contratos_teto_faixa;
alter table public.contratos drop constraint if exists contratos_franquia_faixa;
alter table public.contratos drop column if exists valor_hora_excedente;
alter table public.contratos drop column if exists saldo_validade_periodos;
alter table public.contratos drop column if exists saldo_teto_percentual;
alter table public.contratos drop column if exists horas_franquia_periodo;
alter table public.contratos drop column if exists politica_sla_id;
alter table public.cargos drop constraint if exists cargos_fator_consumo_faixa;
alter table public.cargos drop column if exists fator_consumo_horas;

drop table if exists public.politica_sla_metas;
drop table if exists public.politicas_sla;
drop table if exists public.feriados;
drop table if exists public.calendarios_expediente;
drop table if exists public.suporte_configuracoes;
drop table if exists public.cliente_contatos;

drop function if exists public.membro_pode_no_setor(uuid, uuid, uuid, public.permissao_cargo);
drop function if exists public.contrato_em_vigor_em(uuid, date);
drop function if exists public.passo_da_periodicidade(text);
drop function if exists public.janelas_de_expediente_validas(jsonb);

drop type if exists public.evento_fechamento;
drop type if exists public.modo_contagem_sla;
drop type if exists public.tipo_interacao;
drop type if exists public.status_chamado;
drop type if exists public.nivel_atendimento;
drop type if exists public.prioridade_chamado;
drop type if exists public.origem_chamado;
