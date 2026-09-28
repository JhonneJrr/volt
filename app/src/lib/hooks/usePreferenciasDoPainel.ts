import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { avisar } from '../avisos';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { META_NAO_INVALIDA_PAINEL, podeLimparLocalAposGravar } from '../painel/chaves';
import type { IdDoItemDoHoje, PlacarDoDia, PreferenciasDoPainel } from '../painel/tipos';
import { lerPreferencias, registrarPlacar, salvarPreferencias } from '../services/preferenciasDoPainel';
import type { UUID } from '../../types';

/**
 * A preferência do Painel (spec §5.5, §5.6; D7, D21).
 *
 * Chave PRÓPRIA, fora de `['painel']`: gravar preferência não pode fazer as
 * nove consultas voltarem (e o `MutationCache` global não invalida as
 * mutações daqui — `META_NAO_INVALIDA_PAINEL`).
 */
export const CHAVE_PREFERENCIAS_DO_PAINEL = ['preferencias-do-painel'] as const;
const INTERVALO_DE_AGRUPAMENTO_MS = 500;
const AVISO_DE_FALHA = 'Não consegui guardar suas preferências agora.';

const VAZIA: PreferenciasDoPainel = { ordem: [], escondidos: [], recolhidos: [], placar_do_dia: null, atualizado_em: '' };

function exigir(id: UUID | null): UUID {
  if (id === null) throw new Error('Painel: preferência sem empresa ou sem pessoa');
  return id;
}

function useChave() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  return { espacoId, usuarioId, chave: [...CHAVE_PREFERENCIAS_DO_PAINEL, espacoId, usuarioId] as const };
}

/** Relida ao voltar à aba: outro aparelho pode ter gravado (§5.5). */
export function usePreferenciasDoPainel() {
  const { espacoId, usuarioId, chave } = useChave();
  return useQuery({
    queryKey: chave,
    queryFn: () => lerPreferencias(exigir(espacoId), exigir(usuarioId)),
    enabled: espacoId !== null && usuarioId !== null,
    refetchOnWindowFocus: true,
  });
}

/**
 * Ordem e escondidos, gravados no CONCLUIR (§5.5). Otimista; falhou → volta
 * ao salvo e sobe o aviso de erro. Nada fica "meio salvo".
 */
export function useSalvarOrdemDoPainel() {
  const qc = useQueryClient();
  const { espacoId, usuarioId, chave } = useChave();
  return useMutation({
    meta: META_NAO_INVALIDA_PAINEL,
    mutationFn: (r: { ordem: string[]; escondidos: string[] }) =>
      salvarPreferencias(exigir(espacoId), exigir(usuarioId), r),
    onMutate: async (r) => {
      await qc.cancelQueries({ queryKey: chave });
      const antes = qc.getQueryData<PreferenciasDoPainel | null>(chave);
      qc.setQueryData<PreferenciasDoPainel | null>(chave, { ...(antes ?? VAZIA), ...r });
      return { antes };
    },
    onError: (_erro, _r, contexto) => {
      qc.setQueryData(chave, contexto?.antes ?? null);
      avisar.erro(AVISO_DE_FALHA);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: chave });
    },
  });
}

/**
 * Os recolhidos (§5.6): escrita OTIMISTA e AGRUPADA — uma gravação por rajada
 * de cliques. O estado local vale enquanto há gravação pendente; sem nada
 * pendente, ele segue o que o banco tem (outro aparelho).
 */
export function useRecolhidosDoPainel(): {
  recolhidos: ReadonlySet<string>;
  alternar: (id: string) => void;
  definirTodos: (ids: readonly string[], recolher: boolean) => void;
} {
  const qc = useQueryClient();
  const { espacoId, usuarioId, chave } = useChave();
  const prefs = usePreferenciasDoPainel();
  const [local, setLocal] = useState<ReadonlySet<string> | null>(null);
  const temporizador = useRef<number | null>(null);
  //  A GERACAO avanca a cada `agendar` -- identifica QUAL disparo de
  //  `agendar` originou a gravacao em voo, para `podeLimparLocalAposGravar`
  //  decidir se a resposta dela ainda e a MAIS RECENTE (onda final).
  const geracao = useRef(0);
  //  A rajada ainda nao gravada: se a pagina sair antes dos 500 ms, ela e
  //  gravada na saida (fire-and-forget). Ruling A2 (auditoria externa do
  //  plano): a falha dessa gravacao NAO pode sumir calada num
  //  `.catch(() => undefined)` -- vai para o aviso global de erro, a mesma
  //  API que `useSalvarOrdemDoPainel.onError` ja usa.
  const pendente = useRef<{ espaco: UUID; usuario: UUID; recolhidos: string[] } | null>(null);
  const gravar = useMutation({
    meta: META_NAO_INVALIDA_PAINEL,
    mutationFn: (arg: { recolhidos: string[]; geracao: number }) =>
      salvarPreferencias(exigir(espacoId), exigir(usuarioId), { recolhidos: arg.recolhidos }),
    onError: (_erro, arg) => {
      if (podeLimparLocalAposGravar(arg.geracao, geracao.current)) setLocal(null);
      avisar.erro(AVISO_DE_FALHA);
    },
    onSuccess: (_v, arg) => {
      qc.setQueryData<PreferenciasDoPainel | null>(chave, (antes) => ({ ...(antes ?? VAZIA), recolhidos: arg.recolhidos }));
      if (podeLimparLocalAposGravar(arg.geracao, geracao.current)) setLocal(null);
    },
  });

  useEffect(() => () => {
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    const p = pendente.current;
    if (p !== null) {
      void salvarPreferencias(p.espaco, p.usuario, { recolhidos: p.recolhidos }).catch(() => {
        avisar.erro(AVISO_DE_FALHA);
      });
    }
  }, []);

  const salvos: ReadonlySet<string> = new Set(prefs.data?.recolhidos ?? []);
  const atual = local ?? salvos;

  function agendar(proximo: ReadonlySet<string>) {
    const minhaGeracao = (geracao.current += 1);
    setLocal(proximo);
    if (espacoId !== null && usuarioId !== null) {
      pendente.current = { espaco: espacoId, usuario: usuarioId, recolhidos: [...proximo] };
    }
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => {
      temporizador.current = null;
      pendente.current = null;
      gravar.mutate({ recolhidos: [...proximo], geracao: minhaGeracao });
    }, INTERVALO_DE_AGRUPAMENTO_MS);
  }

  return {
    recolhidos: atual,
    alternar: (id) => {
      const proximo = new Set(atual);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      agendar(proximo);
    },
    definirTodos: (ids, recolher) => {
      const proximo = new Set(atual);
      for (const id of ids) {
        if (recolher) proximo.add(id);
        else proximo.delete(id);
      }
      agendar(proximo);
    },
  };
}

/** D21: o placar do dia. Falhou → sem aviso (§9.2): a próxima atualização manda de novo. */
export function useRegistrarPlacar() {
  const qc = useQueryClient();
  const { espacoId, chave } = useChave();
  return useMutation({
    meta: META_NAO_INVALIDA_PAINEL,
    mutationFn: (n: { vistas: IdDoItemDoHoje[]; zeradas: IdDoItemDoHoje[] }): Promise<PlacarDoDia> =>
      registrarPlacar(exigir(espacoId), n.vistas, n.zeradas),
    onSuccess: (placar) => {
      qc.setQueryData<PreferenciasDoPainel | null>(chave, (antes) => ({ ...(antes ?? VAZIA), placar_do_dia: placar }));
    },
  });
}
