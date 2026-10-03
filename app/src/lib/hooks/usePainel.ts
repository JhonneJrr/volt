import { useQueries, useQuery } from '@tanstack/react-query';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { CHAVE_PAINEL, chaveDoResumo, placeholderDoMesmoEspaco } from '../painel/chaves';
import type { ItemDoHoje, ModuloDoHoje, ResumoDeModulo } from '../painel/tipos';
import {
  buscarFluxoDeCaixaDoPainel,
  buscarOrcadoVersusRealizado,
  buscarResumo,
  buscarResumoComercial,
  buscarResumoDeContas,
  buscarResumoDeContratos,
  buscarResumoDeFaturamento,
  buscarResumoDeSuporte,
  buscarResumoDeVendas,
  buscarTotaisDoPainel,
} from '../services/painel';
import { listarUltimosLancamentos } from '../services/transacoes';
import { useHojeDoEspaco } from './useExtrato';
import type { DataISO, Transacao, UUID } from '../../types';
import type {
  FluxoDeCaixaDoPainel,
  OrcadoVersusRealizado,
  ResumoComercial,
  ResumoDeContas,
  ResumoDeContratos,
  ResumoDeFaturamento,
  ResumoDeSuporte,
  ResumoDeVendas,
  TotaisDoPainel,
} from '../painel/tipos';

/**
 * Os hooks do Painel novo (spec 2026-09-26-painel-novo §8.1, §8.2).
 *
 * 🔴 A faixa Hoje chama OS MESMOS resumos que os blocos (`chaveDoResumo`): os
 * dois números saem da mesma resposta e nunca discordam (§5.4).
 * 🔴 O `hoje` do fuso entra na chave: a virada do dia refaz a consulta sozinha.
 * 🔴 Ruling A1 (auditoria externa do plano): o valor velho só rola de mês para
 * mês NA MESMA empresa — `placeholderDoMesmoEspaco` (lib/painel/chaves.ts)
 * substitui um `keepPreviousData` cru, que devolveria o número de outra
 * empresa pelo instante entre trocar de espaço e a nova consulta responder.
 */

/** §8.2: 60 s com a aba visível, confere ao voltar. `placeholderData` entra por hook (precisa do `espacoId` atual). */
export const OPCOES_AO_VIVO = {
  refetchInterval: 60_000,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: true,
} as const;

//  A chave dos resumos é PURA e mora em `lib/painel/chaves.ts` (o teste da
//  virada do dia a alcança em Node); daqui ela é reexportada.
export { MODULOS_SEM_COMPETENCIA, chaveDoResumo } from '../painel/chaves';

function exigir(id: UUID | null): UUID {
  if (id === null) throw new Error('Painel: consulta sem empresa ativa');
  return id;
}

export function useTotaisDoPainel(competencia: DataISO) {
  const { espacoId } = useEspacoAtivo();
  const { hoje } = useHojeDoEspaco();
  return useQuery({
    queryKey: [...CHAVE_PAINEL, espacoId, 'totais', competencia, hoje],
    queryFn: () => buscarTotaisDoPainel(exigir(espacoId), competencia),
    enabled: espacoId !== null && hoje !== null,
    ...OPCOES_AO_VIVO,
    placeholderData: placeholderDoMesmoEspaco<TotaisDoPainel>(espacoId),
  });
}

/** O hero (0074): caixa REALIZADO do mes. Chave propria COM competencia; mutacoes invalidam a raiz `['painel']` e ela herda. */
export function useFluxoDeCaixaDoPainel(competencia: DataISO) {
  const { espacoId } = useEspacoAtivo();
  const { hoje } = useHojeDoEspaco();
  return useQuery({
    queryKey: [...CHAVE_PAINEL, espacoId, 'fluxo', competencia, hoje],
    queryFn: () => buscarFluxoDeCaixaDoPainel(exigir(espacoId), competencia),
    enabled: espacoId !== null && hoje !== null,
    ...OPCOES_AO_VIVO,
    placeholderData: placeholderDoMesmoEspaco<FluxoDeCaixaDoPainel>(espacoId),
  });
}

export function useOrcadoVersusRealizado(competencia: DataISO, habilitado = true) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_PAINEL, espacoId, 'orcado', competencia],
    queryFn: () => buscarOrcadoVersusRealizado(exigir(espacoId), competencia),
    enabled: habilitado && espacoId !== null,
    ...OPCOES_AO_VIVO,
    placeholderData: placeholderDoMesmoEspaco<OrcadoVersusRealizado>(espacoId),
  });
}

function useResumoBase<T>(modulo: ModuloDoHoje, competencia: DataISO | null, habilitado: boolean, buscar: (espaco: UUID) => Promise<T>) {
  const { espacoId } = useEspacoAtivo();
  const { hoje } = useHojeDoEspaco();
  return useQuery({
    queryKey: chaveDoResumo(espacoId, modulo, competencia, hoje),
    queryFn: () => buscar(exigir(espacoId)),
    enabled: habilitado && espacoId !== null && hoje !== null,
    ...OPCOES_AO_VIVO,
    // `T` genérico não prova ao TS que exclui função (`NonFunctionGuard<T>`
    // não resolve por conditional type com generic não concretizado); os
    // seis chamadores abaixo são todos com T concreto (nunca função).
    placeholderData: placeholderDoMesmoEspaco<T>(espacoId) as never,
  });
}

export function useResumoDeContas(habilitado = true) {
  return useResumoBase<ResumoDeContas>('contas', null, habilitado, buscarResumoDeContas);
}
export function useResumoComercial(competencia: DataISO, habilitado = true) {
  return useResumoBase<ResumoComercial>('comercial', competencia, habilitado, (e) => buscarResumoComercial(e, competencia));
}
export function useResumoDeVendas(competencia: DataISO, habilitado = true) {
  return useResumoBase<ResumoDeVendas>('vendas', competencia, habilitado, (e) => buscarResumoDeVendas(e, competencia));
}
export function useResumoDeContratos(habilitado = true) {
  return useResumoBase<ResumoDeContratos>('contratos', null, habilitado, buscarResumoDeContratos);
}
export function useResumoDeFaturamento(competencia: DataISO, habilitado = true) {
  return useResumoBase<ResumoDeFaturamento>('faturamento', competencia, habilitado, (e) => buscarResumoDeFaturamento(e, competencia));
}
export function useResumoDeSuporte(competencia: DataISO, habilitado = true) {
  return useResumoBase<ResumoDeSuporte>('suporte', competencia, habilitado, (e) => buscarResumoDeSuporte(e, competencia));
}

/** O que a faixa Hoje recebe por módulo (a mesma forma de `RespostaDeFonte`, reguaDoHoje.ts). */
export interface FonteDoHoje {
  modulo: ModuloDoHoje;
  estado: 'carregando' | 'erro' | 'pronto';
  /** A ÚLTIMA lista boa: numa atualização que falha, os itens FICAM (§9.7). */
  pendencias: readonly ItemDoHoje[] | null;
  dados: ResumoDeModulo | undefined;
  erro: unknown;
  /** `dataUpdatedAt` da consulta: avança a cada busca CONCLUÍDA, mesmo que o
   * dado volte igual. É o sinal de "rodada nova" para o placar tentar de
   * novo (fix round 1, achado 2) sem depender de a quantidade ter mudado. */
  atualizadoEm: number;
}

/**
 * A faixa Hoje (§5.4): `useQueries` sobre os resumos dos módulos que o cargo
 * vê — lista dinâmica, sem hook condicional. Mesma chave dos blocos.
 */
export function useFaixaHoje(modulos: readonly ModuloDoHoje[], competencia: DataISO): FonteDoHoje[] {
  const { espacoId } = useEspacoAtivo();
  const { hoje } = useHojeDoEspaco();
  const resultados = useQueries({
    queries: modulos.map((modulo) => ({
      queryKey: chaveDoResumo(espacoId, modulo, competencia, hoje),
      queryFn: () => buscarResumo(modulo, exigir(espacoId), competencia),
      enabled: espacoId !== null && hoje !== null,
      ...OPCOES_AO_VIVO,
      placeholderData: placeholderDoMesmoEspaco<ResumoDeModulo>(espacoId),
    })),
  });
  return modulos.map((modulo, i) => {
    const r = resultados[i];
    const dados = r?.data;
    return {
      modulo,
      estado: r?.isError ? 'erro' : dados === undefined ? 'carregando' : 'pronto',
      pendencias: dados?.pendencias ?? null,
      dados,
      erro: r?.error ?? null,
      atualizadoEm: r?.dataUpdatedAt ?? 0,
    };
  });
}

/** A fita do Painel (§6.11): consulta própria, 40 linhas. */
export function useUltimosLancamentos(de: DataISO, ate: DataISO, habilitado = true) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_PAINEL, espacoId, 'ultimos', de, ate],
    queryFn: () => listarUltimosLancamentos(exigir(espacoId), de, ate),
    enabled: habilitado && espacoId !== null,
    ...OPCOES_AO_VIVO,
    placeholderData: placeholderDoMesmoEspaco<Transacao[]>(espacoId),
  });
}
