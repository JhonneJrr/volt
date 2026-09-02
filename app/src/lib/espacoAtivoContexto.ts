import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { useSessao } from './hooks/useAuth';
import type { Espaco, UUID } from '../types';

/**
 * O ESPAÇO ATIVO — qual "caixa" as seis tabelas financeiras estão mostrando.
 *
 * Depois da migration 0024, `contas`, `categorias`, `transacoes`, `orcamentos`,
 * `metas` e `aportes` são chaveadas por `espaco_id`, não mais pelo usuário. O
 * espaço PESSOAL de cada pessoa reusa o uuid dela (`espacos.id = auth.users.id`,
 * backfill da 0022), então o padrão — `espacoId = uid` — é exatamente o
 * comportamento de antes da fase Empresa: quem nunca criou empresa não percebe
 * nada. Esse é o teste de aceite da fase.
 *
 * ── Por que filtrar no cliente, se o RLS já filtra ──────────────────────────
 * Porque o RLS deixou de ser o `where` e virou só o teto. Um membro de dois
 * espaços passa nas policies dos DOIS: sem `.eq('espaco_id', ...)` nos services,
 * a tela SOMARIA o caixa da empresa ao bolso pessoal. O risco aqui não é
 * vazamento, é MISTURA — e mistura silenciosa é bem mais difícil de achar.
 *
 * Contexto e hooks moram neste arquivo `.ts` (sem JSX) e o provider mora em
 * `espacoAtivo.tsx`: é a mesma separação de `components/fluxo/marContexto.ts`,
 * e serve para não somar avisos `react(only-export-components)` ao baseline do
 * lint (um arquivo que exporta componente não deve exportar mais nada).
 */

/** Chave do localStorage. Prefixo `volt.` para não colidir com `theme`. */
export const CHAVE_ESPACO_ATIVO = 'volt.espacoAtivo';

export interface ValorEspacoAtivo {
  /** Espaço cujas linhas as telas mostram. Enquanto não há sessão, `null`. */
  espacoId: UUID | null;
  /** Troca o espaço ativo (persiste em localStorage e revalida as 6 entidades). */
  setEspacoId: (id: UUID) => void;
  /** `true` quando o espaço ativo é o pessoal (id === uid do usuário logado). */
  ehPessoal: boolean;
  /** uid da sessão — que é também o id do espaço pessoal. `null` sem sessão. */
  usuarioId: UUID | null;
}

/**
 * Padrão INERTE: fora do provider (rotas `/__preview/*`, que rodam sem sessão)
 * `espacoId` é `null`, os hooks de dados ficam `enabled: false` e nada é
 * consultado — em vez de estourar.
 */
export const ContextoEspacoAtivo = createContext<ValorEspacoAtivo>({
  espacoId: null,
  setEspacoId: () => {},
  ehPessoal: true,
  usuarioId: null,
});

/** Espaço ativo. Ver o padrão inerte acima para o uso fora do provider. */
export function useEspacoAtivo(): ValorEspacoAtivo {
  return useContext(ContextoEspacoAtivo);
}

/** O que o seletor de espaço (T8) e a validação do valor salvo precisam saber. */
export type EspacoResumo = Pick<Espaco, 'id' | 'nome' | 'pessoal'> &
  // Fase Perfil (02/09): a página de Perfil mostra razão social e CNPJ da
  // empresa ativa. Opcionais para os mocks/consumidores antigos não mudarem.
  Partial<Pick<Espaco, 'cnpj' | 'razao_social'>>;

/**
 * Espaços de que o usuário é membro. A consulta é `select id, nome, pessoal from
 * espacos` — o RLS da 0022 (`id in (select espacos_meus())`) é quem a restringe,
 * então não há filtro a escrever aqui.
 */
export function useEspacos() {
  const { data: sessao } = useSessao();
  const uid = sessao?.user?.id ?? null;

  return useQuery({
    queryKey: ['espacos', 'meus', uid],
    enabled: uid !== null,
    queryFn: async (): Promise<EspacoResumo[]> => {
      const { data, error } = await supabase
        .from('espacos')
        .select('id, nome, pessoal, cnpj, razao_social')
        .order('pessoal', { ascending: false })
        .order('nome', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}
