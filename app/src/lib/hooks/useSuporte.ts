import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  abrirChamado, abrirContinuacao, consumoDeHoras, corrigirApontamento, definirValorHoraAvulsa, excluirApontamento,
  executarAcaoNoChamado, fecharPeriodo, horasAFaturar, lerChamado, lerConfiguracaoDoSuporte,
  listarApontamentos, listarEventosDoFechamento, listarFechamentos, listarFila, listarInteracoes,
  pegarProximoChamado, periodosAFechar, previaDeVencimentos, reabrirFechamento, removerFeriado,
  salvarCalendario, salvarFeriado, salvarPoliticaSla, traduzirErroDeSuporte, apontar,
  type AcaoNoChamado, type EntradaDeChamado, type FiltroDaFila, type PoliticaComMetas,
} from '../services/suporte';
import type { JanelasDeExpediente, OrigemChamado, PrioridadeChamado } from '../suporte';
import { CHAVE_CONTRATOS } from './useContratos';
import { avisar } from '../avisos';
import type { DataISO, UUID } from '../../types';

/**
 * Suporte fase 1 (setor 8, `8.1`-`8.6`). SEM `onMutate` em NENHUMA mutacao:
 * mostrar "resolvido" e reverter depois que o banco recusou por alcada seria
 * mentir sobre autorizacao (molde de `useContratos.ts`). O erro passa SEMPRE por
 * `traduzirErroDeSuporte` (reexportado por `services/suporte.ts`, mas definido
 * em `services/suporteErros.ts` -- puro, sem `import supabase`).
 *
 * 🔴 O RELOGIO NAO E RECALCULADO AQUI: toda acao invalida a chave do chamado e
 * a da fila, e o vencimento volta do banco (§6.1).
 */
export const CHAVE_SUPORTE = ['suporte'] as const;

export function useFilaDeChamados(espacoId: UUID | null, filtro: FiltroDaFila) {
  return useQuery({
    queryKey: [...CHAVE_SUPORTE, 'fila', espacoId, filtro],
    queryFn: () => listarFila(espacoId as UUID, filtro),
    enabled: espacoId !== null,
    //  Os relogios da fila mudam de estado com o tempo: releitura a cada minuto.
    refetchInterval: 60_000,
  });
}

export function useChamado(chamadoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'chamado', chamadoId], queryFn: () => lerChamado(chamadoId as UUID), enabled: chamadoId !== null });
}

export function useInteracoes(chamadoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'interacoes', chamadoId], queryFn: () => listarInteracoes(chamadoId as UUID), enabled: chamadoId !== null });
}

export function useApontamentos(chamadoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'apontamentos', chamadoId], queryFn: () => listarApontamentos(chamadoId as UUID), enabled: chamadoId !== null });
}

export function useConfiguracaoDoSuporte(espacoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'configuracao', espacoId], queryFn: () => lerConfiguracaoDoSuporte(espacoId as UUID), enabled: espacoId !== null });
}

export function useConsumoDeHoras(contratoId: UUID | null, referencia: DataISO) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'consumo', contratoId, referencia], queryFn: () => consumoDeHoras(contratoId as UUID, referencia), enabled: contratoId !== null });
}

export function useFechamentos(contratoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'fechamentos', contratoId], queryFn: () => listarFechamentos(contratoId as UUID), enabled: contratoId !== null });
}

export function useEventosDoFechamento(fechamentoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'eventos', fechamentoId], queryFn: () => listarEventosDoFechamento(fechamentoId as UUID), enabled: fechamentoId !== null });
}

export function usePeriodosAFechar(contratoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'periodos', contratoId], queryFn: () => periodosAFechar(contratoId as UUID), enabled: contratoId !== null });
}

export function useHorasAFaturar(espacoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'a-faturar', espacoId], queryFn: () => horasAFaturar(espacoId as UUID), enabled: espacoId !== null });
}

export function usePreviaDeVencimentos(politicaId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'previa', politicaId], queryFn: () => previaDeVencimentos(politicaId as UUID), enabled: politicaId !== null, refetchInterval: 60_000 });
}

function invalidarSuporte(qc: ReturnType<typeof useQueryClient>): void {
  qc.invalidateQueries({ queryKey: [...CHAVE_SUPORTE] });
}

export function useAbrirChamado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: EntradaDeChamado) => abrirChamado(e),
    onSuccess: () => {
      invalidarSuporte(qc);
      //  O contato criado inline (4.3) aparece na ficha do cliente.
      qc.invalidateQueries({ queryKey: ['clientes', 'contatos'] });
      avisar.sucesso('Chamado aberto');
    },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

const TOAST_DA_ACAO: Record<AcaoNoChamado['acao'], string> = {
  responder: 'Registrado no chamado',
  mudar_status: 'Status atualizado',
  escalonar: 'Chamado escalonado',
  atribuir: 'Responsável atualizado',
  mudar_prioridade: 'Prioridade alterada',
  resolver: 'Chamado resolvido',
  homologar: 'Solução confirmada pelo cliente',
  reabrir: 'Chamado reaberto',
  cancelar: 'Chamado cancelado',
};

export function useAbrirContinuacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { chamadoOrigemId: UUID; origem: OrigemChamado; prioridade: PrioridadeChamado; titulo: string; descricao: string }) =>
      abrirContinuacao(p.chamadoOrigemId, { origem: p.origem, prioridade: p.prioridade, titulo: p.titulo, descricao: p.descricao }),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Chamado de continuação aberto'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useAcaoNoChamado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: AcaoNoChamado) => executarAcaoNoChamado(a),
    onSuccess: (_d, a) => {
      invalidarSuporte(qc);
      avisar.sucesso(TOAST_DA_ACAO[a.acao]);
    },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function usePegarProximo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (setorId: UUID) => pegarProximoChamado(setorId),
    onSuccess: (id) => {
      invalidarSuporte(qc);
      //  Fila vazia NAO e erro: e o toast que diz.
      avisar.sucesso(id === null ? 'Nenhum chamado sem responsável nesta fila' : 'Chamado atribuído a você');
    },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useApontar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { chamadoId: UUID; data: DataISO; minutos: number; descricao: string; faturavel: boolean }) =>
      apontar(p.chamadoId, p.data, p.minutos, p.descricao, p.faturavel),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Horas apontadas'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useCorrigirApontamento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: UUID; data: DataISO; minutos: number; descricao: string; faturavel: boolean }) =>
      corrigirApontamento(p.id, p.data, p.minutos, p.descricao, p.faturavel),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Apontamento corrigido'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useExcluirApontamento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => excluirApontamento(id),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Apontamento excluído'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useFecharPeriodo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { contratoId: UUID; periodoInicio: DataISO }) => fecharPeriodo(p.contratoId, p.periodoInicio),
    onSuccess: () => { invalidarSuporte(qc); qc.invalidateQueries({ queryKey: [...CHAVE_CONTRATOS] }); avisar.sucesso('Período fechado'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useReabrirFechamento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { fechamentoId: UUID; motivo: string }) => reabrirFechamento(p.fechamentoId, p.motivo),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Período reaberto'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useSalvarCalendario(espacoId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: { id: UUID | null; nome: string; fuso: string; janelas: JanelasDeExpediente; padrao: boolean }) => salvarCalendario(espacoId as UUID, c),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Calendário salvo'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useSalvarFeriado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { calendarioId: UUID; data: DataISO; descricao: string }) => salvarFeriado(p.calendarioId, p.data, p.descricao),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Feriado salvo'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useRemoverFeriado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => removerFeriado(id),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Feriado removido'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useSalvarPoliticaSla(espacoId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: Omit<PoliticaComMetas, 'id'> & { id: UUID | null }) => salvarPoliticaSla(espacoId as UUID, p),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Política de SLA salva'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useDefinirValorHoraAvulsa(espacoId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (valor: number | null) => definirValorHoraAvulsa(espacoId as UUID, valor),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Valor da hora avulsa salvo'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}
