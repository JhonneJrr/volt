import { supabase } from '../supabase';
import type {
  EstadoDeSla, JanelasDeExpediente, ModoContagemSla, NivelAtendimento, OrigemChamado,
  PrioridadeChamado, StatusChamado,
} from '../suporte';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Suporte fase 1 (setor 8 do mapa, `8.1` a `8.6`, migrations 0063 + 0064).
 *
 * 🔴 A fila, os filtros e a ficha leem `chamados_com_sla` -- NUNCA
 * `chamados` cru (§3 P3 da spec): o encerrado por decurso só existe em
 * `status_efetivo`. Toda escrita é RPC `security definer`; nenhuma tabela desta
 * fase aceita insert/update direto (seladas, 42501).
 *
 * 🔴 EMBED PARA-UM É OBJETO (`CLAUDE.md`): `cliente`, `setor` e `contato` são
 * lidos como `linha.cliente?.nome`, sem `[0]`. E `chamados` tem DUAS FKs para
 * `cliente_contatos` (`contato_id` e `homologado_por_contato_id`): o embed do
 * solicitante precisa de `!fk_chamado_contato`, ou o PostgREST devolve
 * PGRST201 (relação ambígua).
 */

export type TipoInteracao =
  | 'resposta_publica' | 'nota_interna' | 'mudanca_status' | 'escalonamento'
  | 'atribuicao' | 'mudanca_prioridade' | 'reabertura' | 'homologacao';

export interface ChamadoDaFila {
  id: UUID; numero: number; titulo: string; status: StatusChamado; status_efetivo: StatusChamado;
  prioridade: PrioridadeChamado; nivel: NivelAtendimento; responsavel_id: UUID | null; setor_id: UUID;
  cliente_id: UUID; contrato_id: UUID | null; contato_id: UUID | null; origem: OrigemChamado; categoria: string | null;
  criado_em: DataHoraISO; primeira_resposta_vence_em: DataHoraISO; primeira_resposta_em: DataHoraISO | null;
  resolucao_vence_em: DataHoraISO; resolvido_em: DataHoraISO | null; pausado_desde: DataHoraISO | null;
  sla_resposta: EstadoDeSla | null; sla_resolucao: EstadoDeSla | null;
  /*
   *  ANEXO 2 da Task 11 (fase Hierarquia, 22/09): o embed `cliente:clientes(nome)`
   * SAIU daqui. Embed e leitura SEPARADA sob a RLS de quem chama, e desde a 0071
   * `clientes_select` exige `ver_comercial` -- para um cargo deste modulo sem
   * aquele verbo o embed voltaria `null` e o nome sumiria da lista, em silencio.
   * A tela resolve o nome pela view `clientes_para_escolha`
   * (`useNomesDeClientes`, `lib/hooks/useEscolhas.ts`).
   */
  setor: { nome: string } | null;
}

export interface ChamadoCompleto extends ChamadoDaFila {
  descricao: string; solucao: string | null; homologado_em: DataHoraISO | null; encerrado_em: DataHoraISO | null;
  continuacao_de_id: UUID | null; faturavel: boolean; pausa_acumulada_min: number;
  sla_snapshot: {
    calendario_id: UUID; dias_para_encerrar: number;
    metas: Record<PrioridadeChamado, { modo: ModoContagemSla; primeira_resposta_min: number; resolucao_min: number }>;
  };
  contato: { nome: string; email: string | null; telefone: string | null } | null;
}

export type FiltroResponsavel = 'todos' | 'meus' | 'sem';
export interface FiltroDaFila {
  setorId: UUID | null; status: StatusChamado[]; prioridade: PrioridadeChamado | null;
  responsavel: FiltroResponsavel; estadoSla: EstadoDeSla | null; usuarioId: UUID | null;
}
export interface InteracaoDoChamado {
  id: UUID; tipo: TipoInteracao; texto: string | null; de_valor: string | null; para_valor: string | null;
  autor_id: UUID | null; criado_em: DataHoraISO;
}
export interface Apontamento {
  id: UUID; usuario_id: UUID; data_trabalho: DataISO; minutos: number; descricao: string; faturavel: boolean;
  fator_consumo: number | string; fechamento_id: UUID | null; fatura_item_id: UUID | null; criado_em: DataHoraISO;
}
export interface EntradaDeChamado {
  cliente_id: UUID; contato_id: UUID | null; novo_contato: NovoContato | null; contrato_id: UUID | null;
  setor_id: UUID | null; origem: OrigemChamado; prioridade: PrioridadeChamado; titulo: string; descricao: string;
  categoria: string | null; faturavel: boolean;
}
export interface NovoContato { nome: string; email?: string | null; telefone?: string | null; cargo?: string | null }
export type AcaoNoChamado =
  | { acao: 'responder'; chamadoId: UUID; texto: string; publica: boolean }
  | { acao: 'mudar_status'; chamadoId: UUID; status: 'em_atendimento' | 'aguardando_cliente'; texto: string | null }
  | { acao: 'escalonar'; chamadoId: UUID; nivel: NivelAtendimento; motivo: string; responsavelId: UUID | null }
  | { acao: 'atribuir'; chamadoId: UUID; responsavelId: UUID | null }
  | { acao: 'mudar_prioridade'; chamadoId: UUID; prioridade: PrioridadeChamado; texto: string | null }
  | { acao: 'resolver'; chamadoId: UUID; solucao: string }
  | { acao: 'homologar'; chamadoId: UUID; contatoId: UUID; via: OrigemChamado }
  | { acao: 'reabrir'; chamadoId: UUID; motivo: string }
  | { acao: 'cancelar'; chamadoId: UUID; motivo: string };
export interface ConsumoDoPeriodo {
  tem_pacote: boolean; fechado?: boolean; periodo_inicio?: DataISO | null; periodo_fim?: DataISO;
  franquia_horas?: number; consumido_horas?: number; saldo_disponivel_horas?: number; excedente_horas?: number;
  valor_excedente?: number;
}
/**
 * Uma linha de `contrato_fechamentos_horas` (`8.6`, migrations 0064 T5+T6).
 * 🔴 A FOTO DO PACOTE: `franquia_horas` e `valor_hora_excedente` nasceram no
 * `create table` (T5); `saldo_teto_percentual`/`saldo_validade_periodos`
 * entraram por `alter table` na T6 -- o refechamento de um período reaberto
 * REUSA esta foto inteira (nunca o pacote atual do contrato). Colunas
 * `numeric` chegam do PostgREST como STRING.
 */
export interface FechamentoDeHoras {
  id: UUID; contrato_id: UUID; periodo_inicio: DataISO; periodo_fim: DataISO; situacao: 'fechado' | 'reaberto';
  franquia_horas: string; consumido_horas: string; saldo_anterior_usado_horas: string; saldo_gerado_horas: string;
  saldo_expira_apos: DataISO | null; saldo_teto_percentual: string; saldo_validade_periodos: number | null;
  excedente_horas: string; valor_hora_excedente: string; valor_excedente: string; fatura_item_id: UUID | null;
  fechado_em: DataHoraISO;
}
export interface EventoDeFechamento {
  id: UUID; evento: 'fechado' | 'reaberto'; motivo: string | null; autor_id: UUID | null; criado_em: DataHoraISO;
}
export interface PeriodoAFechar { periodo_inicio: DataISO; periodo_fim: DataISO; situacao: 'aberto' | 'reaberto' }
export interface HorasAFaturar {
  valor_hora_avulsa: number | null; excedentes: ExcedenteAFaturar[]; atendimentos: AtendimentoAFaturar[];
}
export interface ExcedenteAFaturar {
  fechamento_id: UUID; cliente_id: UUID; cliente_nome: string; contrato_id: UUID; contrato_numero: number | null;
  periodo_inicio: DataISO; periodo_fim: DataISO; excedente_horas: number; valor_excedente: number;
}
export interface AtendimentoAFaturar {
  chamado_id: UUID; chamado_numero: number; chamado_titulo: string; cliente_id: UUID; cliente_nome: string;
  minutos: number; apontamento_ids: UUID[];
}
export interface CalendarioComFeriados {
  id: UUID; nome: string; fuso: string; padrao: boolean; janelas: JanelasDeExpediente;
  feriados: Array<{ id: UUID; data: DataISO; descricao: string }>;
}
export interface PoliticaComMetas {
  id: UUID; nome: string; calendario_id: UUID; dias_para_encerrar: number; padrao: boolean; ativa: boolean;
  metas: Array<{ prioridade: PrioridadeChamado; modo: ModoContagemSla; primeira_resposta_min: number; resolucao_min: number }>;
}
export interface ConfiguracaoDoSuporte {
  calendarios: CalendarioComFeriados[]; politicas: PoliticaComMetas[]; valor_hora_avulsa: number | null;
}

const COLUNAS_FILA =
  'id, numero, titulo, status, status_efetivo, prioridade, nivel, responsavel_id, setor_id, cliente_id, contrato_id, contato_id, origem, categoria, criado_em, primeira_resposta_vence_em, primeira_resposta_em, resolucao_vence_em, resolvido_em, pausado_desde, sla_resposta, sla_resolucao, setor:setores(nome)';

const COLUNAS_FICHA =
  'id, numero, titulo, status, status_efetivo, prioridade, nivel, responsavel_id, setor_id, cliente_id, contrato_id, contato_id, origem, categoria, criado_em, primeira_resposta_vence_em, primeira_resposta_em, resolucao_vence_em, resolvido_em, pausado_desde, sla_resposta, sla_resolucao, descricao, solucao, homologado_em, encerrado_em, continuacao_de_id, faturavel, pausa_acumulada_min, sla_snapshot, setor:setores(nome), contato:cliente_contatos!fk_chamado_contato(nome, email, telefone)';

/** A fila (§9.1) -- "vence primeiro" é a ordenação PADRÃO e ÚNICA desta fase. */
export async function listarFila(espacoId: UUID, filtro: FiltroDaFila): Promise<ChamadoDaFila[]> {
  let q = supabase.from('chamados_com_sla').select(COLUNAS_FILA).eq('espaco_id', espacoId);
  if (filtro.setorId !== null) q = q.eq('setor_id', filtro.setorId);
  if (filtro.status.length > 0) q = q.in('status_efetivo', filtro.status);
  if (filtro.prioridade !== null) q = q.eq('prioridade', filtro.prioridade);
  if (filtro.responsavel === 'meus' && filtro.usuarioId !== null) q = q.eq('responsavel_id', filtro.usuarioId);
  if (filtro.responsavel === 'sem') q = q.is('responsavel_id', null);
  if (filtro.estadoSla !== null) q = q.eq('sla_resolucao', filtro.estadoSla);
  const { data, error } = await q.order('resolucao_vence_em', { ascending: true }).order('numero', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function lerChamado(chamadoId: UUID): Promise<ChamadoCompleto | null> {
  const { data, error } = await supabase.from('chamados_com_sla').select(COLUNAS_FICHA).eq('id', chamadoId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function listarInteracoes(chamadoId: UUID): Promise<InteracaoDoChamado[]> {
  const { data, error } = await supabase
    .from('chamado_interacoes')
    .select('id, tipo, texto, de_valor, para_valor, autor_id, criado_em')
    .eq('chamado_id', chamadoId)
    .order('criado_em', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function listarApontamentos(chamadoId: UUID): Promise<Apontamento[]> {
  const { data, error } = await supabase
    .from('apontamentos')
    .select('id, usuario_id, data_trabalho, minutos, descricao, faturavel, fator_consumo, fechamento_id, fatura_item_id, criado_em')
    .eq('chamado_id', chamadoId)
    .order('data_trabalho', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function abrirChamado(e: EntradaDeChamado): Promise<UUID> {
  const { data, error } = await supabase.rpc('abrir_chamado', {
    p_cliente: e.cliente_id,
    p_contato: e.contato_id,
    p_novo_contato: e.novo_contato,
    p_contrato: e.contrato_id,
    p_setor: e.setor_id,
    p_origem: e.origem,
    p_prioridade: e.prioridade,
    p_titulo: e.titulo,
    p_descricao: e.descricao,
    p_categoria: e.categoria,
    p_faturavel: e.faturavel,
    p_continuacao_de: null,
  });
  if (error) throw error;
  return data;
}

/**
 * Chamado de CONTINUAÇÃO (§5.4): a RPC copia cliente, contato e setor do
 * encerrado (e o contrato, se ainda em vigor -- D14). Os quatro campos copiados
 * vão NULOS de propósito: a RPC recusa com 22023 quem os informa.
 */
export async function abrirContinuacao(
  chamadoOrigemId: UUID,
  e: { origem: OrigemChamado; prioridade: PrioridadeChamado; titulo: string; descricao: string },
): Promise<UUID> {
  const { data, error } = await supabase.rpc('abrir_chamado', {
    p_cliente: null,
    p_contato: null,
    p_novo_contato: null,
    p_contrato: null,
    p_setor: null,
    p_origem: e.origem,
    p_prioridade: e.prioridade,
    p_titulo: e.titulo,
    p_descricao: e.descricao,
    p_categoria: null,
    p_faturavel: true,
    p_continuacao_de: chamadoOrigemId,
  });
  if (error) throw error;
  return data;
}

export async function executarAcaoNoChamado(a: AcaoNoChamado): Promise<void> {
  const chamada = (() => {
    switch (a.acao) {
      case 'responder':
        return supabase.rpc('responder_chamado', { p_chamado: a.chamadoId, p_texto: a.texto, p_publica: a.publica });
      case 'mudar_status':
        return supabase.rpc('mudar_status_chamado', { p_chamado: a.chamadoId, p_status: a.status, p_texto: a.texto });
      case 'escalonar':
        return supabase.rpc('escalonar_chamado', {
          p_chamado: a.chamadoId, p_nivel: a.nivel, p_motivo: a.motivo, p_responsavel: a.responsavelId,
        });
      case 'atribuir':
        return supabase.rpc('atribuir_chamado', { p_chamado: a.chamadoId, p_responsavel: a.responsavelId });
      case 'mudar_prioridade':
        return supabase.rpc('mudar_prioridade_chamado', {
          p_chamado: a.chamadoId, p_prioridade: a.prioridade, p_texto: a.texto,
        });
      case 'resolver':
        return supabase.rpc('resolver_chamado', { p_chamado: a.chamadoId, p_solucao: a.solucao });
      case 'homologar':
        return supabase.rpc('homologar_chamado', { p_chamado: a.chamadoId, p_contato: a.contatoId, p_via: a.via });
      case 'reabrir':
        return supabase.rpc('reabrir_chamado', { p_chamado: a.chamadoId, p_motivo: a.motivo });
      case 'cancelar':
        return supabase.rpc('cancelar_chamado', { p_chamado: a.chamadoId, p_motivo: a.motivo });
    }
  })();
  const { error } = await chamada;
  if (error) throw error;
}

export async function pegarProximoChamado(setorId: UUID): Promise<UUID | null> {
  const { data, error } = await supabase.rpc('pegar_proximo_chamado', { p_setor: setorId });
  if (error) throw error;
  return data;
}

export async function apontar(
  chamadoId: UUID, data: DataISO, minutos: number, descricao: string, faturavel: boolean,
): Promise<UUID> {
  const { data: id, error } = await supabase.rpc('apontar', {
    p_chamado: chamadoId, p_data: data, p_minutos: minutos, p_descricao: descricao, p_faturavel: faturavel,
  });
  if (error) throw error;
  return id;
}

export async function corrigirApontamento(
  id: UUID, data: DataISO, minutos: number, descricao: string, faturavel: boolean,
): Promise<void> {
  const { error } = await supabase.rpc('corrigir_apontamento', {
    p_apontamento: id, p_data: data, p_minutos: minutos, p_descricao: descricao, p_faturavel: faturavel,
  });
  if (error) throw error;
}

export async function excluirApontamento(id: UUID): Promise<void> {
  const { error } = await supabase.rpc('excluir_apontamento', { p_apontamento: id });
  if (error) throw error;
}

export async function consumoDeHoras(contratoId: UUID, referencia: DataISO): Promise<ConsumoDoPeriodo> {
  const { data, error } = await supabase.rpc('consumo_de_horas', { p_contrato: contratoId, p_referencia: referencia });
  if (error) throw error;
  return data;
}

/** Os fechamentos de UM contrato (`8.6`), mais recente primeiro. */
export async function listarFechamentos(contratoId: UUID): Promise<FechamentoDeHoras[]> {
  const { data, error } = await supabase
    .from('contrato_fechamentos_horas')
    .select(
      'id, contrato_id, periodo_inicio, periodo_fim, situacao, franquia_horas, consumido_horas, saldo_anterior_usado_horas, saldo_gerado_horas, saldo_expira_apos, saldo_teto_percentual, saldo_validade_periodos, excedente_horas, valor_hora_excedente, valor_excedente, fatura_item_id, fechado_em',
    )
    .eq('contrato_id', contratoId)
    .order('periodo_inicio', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarEventosDoFechamento(fechamentoId: UUID): Promise<EventoDeFechamento[]> {
  const { data, error } = await supabase
    .from('contrato_fechamento_eventos')
    .select('id, evento, motivo, autor_id, criado_em')
    .eq('fechamento_id', fechamentoId)
    .order('criado_em', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function periodosAFechar(contratoId: UUID): Promise<PeriodoAFechar[]> {
  const { data, error } = await supabase.rpc('periodos_a_fechar', { p_contrato: contratoId });
  if (error) throw error;
  return data ?? [];
}

export async function fecharPeriodo(contratoId: UUID, periodoInicio: DataISO): Promise<UUID> {
  const { data, error } = await supabase.rpc('fechar_periodo_de_horas', {
    p_contrato: contratoId, p_periodo_inicio: periodoInicio,
  });
  if (error) throw error;
  return data;
}

export async function reabrirFechamento(fechamentoId: UUID, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('reabrir_fechamento', { p_fechamento: fechamentoId, p_motivo: motivo });
  if (error) throw error;
}

export async function horasAFaturar(espacoId: UUID): Promise<HorasAFaturar> {
  const { data, error } = await supabase.rpc('horas_a_faturar', { p_espaco: espacoId });
  if (error) throw error;
  return data;
}

export async function lerConfiguracaoDoSuporte(espacoId: UUID): Promise<ConfiguracaoDoSuporte> {
  // Três leituras em paralelo. `feriados:feriados(...)` e `metas:politica_sla_metas(...)`
  // são relações REVERSAS (mãe -> filhas): voltam ARRAY.
  const [cal, pol, conf] = await Promise.all([
    supabase.from('calendarios_expediente')
      .select('id, nome, fuso, padrao, janelas, feriados:feriados(id, data, descricao)')
      .eq('espaco_id', espacoId).order('padrao', { ascending: false }).order('nome'),
    supabase.from('politicas_sla')
      .select('id, nome, calendario_id, dias_para_encerrar, padrao, ativa, metas:politica_sla_metas(prioridade, modo, primeira_resposta_min, resolucao_min)')
      .eq('espaco_id', espacoId).order('padrao', { ascending: false }).order('nome'),
    supabase.from('suporte_configuracoes').select('valor_hora_avulsa').eq('espaco_id', espacoId).maybeSingle(),
  ]);
  if (cal.error) throw cal.error;
  if (pol.error) throw pol.error;
  if (conf.error) throw conf.error;
  return {
    calendarios: cal.data ?? [],
    politicas: pol.data ?? [],
    valor_hora_avulsa: conf.data?.valor_hora_avulsa === null || conf.data === null ? null : Number(conf.data.valor_hora_avulsa),
  };
}

export async function salvarCalendario(
  espacoId: UUID, c: { id: UUID | null; nome: string; fuso: string; janelas: JanelasDeExpediente; padrao: boolean },
): Promise<UUID> {
  const { data, error } = await supabase.rpc('salvar_calendario', {
    p_espaco: espacoId, p_id: c.id, p_nome: c.nome, p_fuso: c.fuso, p_janelas: c.janelas, p_padrao: c.padrao,
  });
  if (error) throw error;
  return data;
}

export async function salvarFeriado(calendarioId: UUID, data: DataISO, descricao: string): Promise<UUID> {
  const { data: id, error } = await supabase.rpc('salvar_feriado', {
    p_calendario: calendarioId, p_data: data, p_descricao: descricao,
  });
  if (error) throw error;
  return id;
}

export async function removerFeriado(feriadoId: UUID): Promise<void> {
  const { error } = await supabase.rpc('remover_feriado', { p_feriado: feriadoId });
  if (error) throw error;
}

export async function salvarPoliticaSla(
  espacoId: UUID, p: Omit<PoliticaComMetas, 'id'> & { id: UUID | null },
): Promise<UUID> {
  const metas = Object.fromEntries(
    p.metas.map((m) => [m.prioridade, { modo: m.modo, primeira_resposta_min: m.primeira_resposta_min, resolucao_min: m.resolucao_min }]),
  );
  const { data, error } = await supabase.rpc('salvar_politica_sla', {
    p_espaco: espacoId,
    p_politica: {
      id: p.id, nome: p.nome, calendario_id: p.calendario_id, dias_para_encerrar: p.dias_para_encerrar,
      padrao: p.padrao, ativa: p.ativa,
    },
    p_metas: metas,
  });
  if (error) throw error;
  return data;
}

export async function definirValorHoraAvulsa(espacoId: UUID, valor: number | null): Promise<void> {
  const { error } = await supabase.rpc('definir_configuracao_suporte', { p_espaco: espacoId, p_valor_hora_avulsa: valor });
  if (error) throw error;
}

export async function previaDeVencimentos(
  politicaId: UUID,
): Promise<Record<PrioridadeChamado, { primeira_resposta_vence_em: DataHoraISO; resolucao_vence_em: DataHoraISO }>> {
  const { data, error } = await supabase.rpc('previa_de_vencimentos', { p_politica: politicaId, p_inicio: null });
  if (error) throw error;
  return data;
}

export { traduzirErroDeSuporte } from './suporteErros';
export { ehTabelaAusente } from '../tabelaAusente';
