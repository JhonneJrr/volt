import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  definirParametrosFiscais,
  listarParametrosFiscais,
  listarTributosDaFatura,
  previaFiscal,
  traduzirErroFiscal,
  type ParametrosDeDefinicaoFiscal,
  type ParametrosDePreviaFiscal,
} from '../services/fiscal';
import { CHAVE_FATURAS } from './useFaturamento';
import { avisar } from '../avisos';
import type { UUID } from '../../types';

/**
 * Fiscal -- os hooks (setor 11 do mapa, microprocessos `11.1` a `11.3`,
 * migration 0062). Molde: `useFaturamento.ts`.
 *
 * As chaves de query deste módulo (`CHAVE_TRIBUTOS_FATURA`,
 * `CHAVE_PARAMETROS_FISCAIS`) NÃO SAEM DAQUI -- nada fora deste arquivo
 * precisa invalidá-las. Diferente de `CHAVE_FATURAS` (`useFaturamento.ts`),
 * que ESTE arquivo importa e invalida (ela é exportada de lá, não daqui).
 *
 * ── As DUAS RPCs NÃO têm `onMutate` e NÃO passam por `criarHooksCrud` ───────
 * Mostrar "vigência criada" e reverter depois que o banco recusou por
 * alçada seria MENTIR SOBRE AUTORIZAÇÃO -- mesma regra da fase de
 * Faturamento (`useFaturamento.ts`).
 *
 * ── `usePreviaFiscal` é `useMutation`, NÃO `useQuery` ───────────────────────
 * `previa_fiscal` é `security definer`, levanta `42501`, e depende de
 * valores que o contador ESTÁ DIGITANDO: como query ela dispararia a cada
 * tecla. Mesma decisão que `usePreviaDeFatura` (`useFaturamento.ts`), pelo
 * mesmo motivo.
 *
 * ── `useDefinirParametrosFiscais` invalida `CHAVE_PARAMETROS_FISCAIS` E
 * `CHAVE_FATURAS` ────────────────────────────────────────────────────────────
 * A vigência nova não muda fatura nenhuma já apurada (a guarda 7 garante),
 * mas muda o que a PRÓXIMA prévia responde, e a lista de faturas mostra
 * prévia. NÃO invalida `CHAVE_TRANSACOES`: definir parâmetro não cria
 * lançamento nenhum.
 */

const CHAVE_TRIBUTOS_FATURA = ['fiscal', 'tributos'] as const;
const CHAVE_PARAMETROS_FISCAIS = ['fiscal', 'parametros'] as const;

/** `11.2`/`11.3` -- os tributos de UMA fatura. `enabled: faturaId !== null`, molde de `useItensDaFatura` (`useFaturamento.ts`). */
export function useTributosDaFatura(faturaId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_TRIBUTOS_FATURA, faturaId],
    queryFn: () => listarTributosDaFatura(faturaId as UUID),
    enabled: faturaId !== null,
  });
}

/** `11.1` -- as vigências de `parametros_fiscais` do espaço. */
export function useParametrosFiscais(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_PARAMETROS_FISCAIS, espacoId],
    queryFn: () => listarParametrosFiscais(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

/**
 * `11.1` -- grava uma vigência nova (APPEND-ONLY, nunca substitui a
 * anterior). SEM `onMutate`: ver o docblock do topo do arquivo.
 */
export function useDefinirParametrosFiscais(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: ParametrosDeDefinicaoFiscal) => definirParametrosFiscais(params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_PARAMETROS_FISCAIS, espacoId] });
      queryClient.invalidateQueries({ queryKey: CHAVE_FATURAS });
      avisar.sucesso('Parâmetros fiscais salvos.');
    },
    onError: (erro) => avisar.erro(traduzirErroFiscal(erro)),
  });
}

/**
 * `11.2`/`4.9.1` -- simula os tributos de um documento hipotético ANTES de
 * a vigência existir. SÓ LEITURA, mas `useMutation`: ver o docblock do topo
 * do arquivo. Disparada pelo bloco "Simular", a cada mudança de valores --
 * nunca no mount.
 */
export function usePreviaFiscal() {
  return useMutation({
    mutationFn: (params: ParametrosDePreviaFiscal) => previaFiscal(params),
    onError: (erro) => avisar.erro(traduzirErroFiscal(erro)),
  });
}
