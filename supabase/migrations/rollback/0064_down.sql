-- ============================================================================
-- 0064_down -- desfaz a 0064. RODA ANTES DA 0062_down, NUNCA DEPOIS.
--
-- NAO devolve verbo nenhum dos cargos (verbo inerte nao faz mal) e NAO remove
-- os valores do enum (0063_down e no-op). NAO apaga `contratos.sla_horas`
-- (nunca foi tocada). APAGA as politicas migradas junto com as tabelas.
-- ============================================================================

-- === DOWN-T6 (a T6 escreve aqui: as cinco funcoes voltam ao corpo COPIADO da 0062/0058) ===

-- === DOWN-T5 (a T5 escreve aqui) ===
drop function if exists public.cancelar_chamado(uuid, text);
drop function if exists public.horas_a_faturar(uuid);
drop function if exists public.periodos_a_fechar(uuid);
drop function if exists public.reabrir_fechamento(uuid, text);
drop function if exists public.fechar_periodo_de_horas(uuid, date);
drop function if exists public.consumo_de_horas(uuid, date);
drop function if exists public.excluir_apontamento(uuid);
drop function if exists public.corrigir_apontamento(uuid, date, integer, text, boolean);
drop function if exists public.apontamento_para_escrita(uuid);
drop function if exists public.apontar(uuid, date, integer, text, boolean);
drop function if exists public.exigir_data_fora_do_fechado(uuid, date);
drop function if exists public.exigir_argumentos_de_apontamento(date, integer, text, boolean);
drop function if exists public.periodo_do_contrato(uuid, date);
drop table if exists public.contrato_fechamento_eventos;
drop table if exists public.contrato_saldo_consumos;
drop table if exists public.apontamentos;
drop table if exists public.contrato_fechamentos_horas;

-- === DOWN-T4 (a T4 escreve aqui) ===
drop view if exists public.chamados_com_sla;
drop function if exists public.previa_de_vencimentos(uuid, timestamptz);
drop function if exists public.definir_configuracao_suporte(uuid, numeric);
drop function if exists public.salvar_politica_sla(uuid, jsonb, jsonb);
drop function if exists public.remover_feriado(uuid);
drop function if exists public.salvar_feriado(uuid, date, text);
drop function if exists public.salvar_calendario(uuid, uuid, text, text, jsonb, boolean);
drop function if exists public.exigir_gerir_suporte(uuid);
drop function if exists public.reabrir_chamado(uuid, text);
drop function if exists public.homologar_chamado(uuid, uuid, public.origem_chamado);
drop function if exists public.resolver_chamado(uuid, text);
drop function if exists public.mudar_prioridade_chamado(uuid, public.prioridade_chamado, text);
drop function if exists public.pegar_proximo_chamado(uuid);
drop function if exists public.atribuir_chamado(uuid, uuid);
drop function if exists public.escalonar_chamado(uuid, public.nivel_atendimento, text, uuid);
drop function if exists public.mudar_status_chamado(uuid, public.status_chamado, text);
drop function if exists public.responder_chamado(uuid, text, boolean);
drop function if exists public.abrir_chamado(uuid, uuid, jsonb, uuid, uuid, public.origem_chamado, public.prioridade_chamado, text, text, text, boolean, uuid);
drop function if exists public.chamado_para_escrita(uuid, public.permissao_cargo);
drop function if exists public.estado_de_sla(timestamptz, timestamptz, timestamptz, boolean, timestamptz);
drop function if exists public.vencimentos_pelo_snapshot(timestamptz, jsonb, public.prioridade_chamado, integer);
drop function if exists public.snapshot_de_politica(uuid);
drop function if exists public.minutos_entre(timestamptz, timestamptz, public.modo_contagem_sla, uuid);
drop function if exists public.somar_minutos(timestamptz, integer, public.modo_contagem_sla, uuid);
drop table if exists public.chamado_interacoes;
drop function if exists public.status_efetivo_do_chamado(public.chamados);
drop table if exists public.chamados;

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
