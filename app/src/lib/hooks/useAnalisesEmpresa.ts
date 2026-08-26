import { useMemo } from 'react';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import {
  type Janela,
  type PontoSerieMensal,
  type TotalPorNome,
  periodoDaJanela,
  porCategoriaNaJanela,
  porSetorNaJanela,
  serieMensal,
} from '../analisesEmpresa';
import { useCategorias } from './useCategorias';
import { useOrcamentos } from './useOrcamentos';
import { useSetores } from './useHierarquia';
import { useTransacoes } from './useTransacoes';
import type { Orcamento } from '../../types';

/**
 * Composição de dados da aba Análises no modo Empresa (microprocessos `2.5`/
 * `2.6`) -- no padrão de `useContas.ts`: `enabled: espacoId !== null` (aqui,
 * herdado dos QUATRO hooks compostos, cada um já gatilha nisso sozinho) e
 * chave de query por ESPAÇO (a de `useTransacoes`, via `queryKeys.transacoes`,
 * já inclui `espacoId` e o filtro `dataInicio`/`dataFim` da janela).
 *
 * `hojeISO` vem do relógio local -- não `new Date().toISOString()`, que é UTC
 * e pode "adiantar" o dia perto da meia-noite no fuso do Brasil.
 */
function hojeLocalISO(): string {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const dia = String(hoje.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export interface AnalisesEmpresaData {
  loading: boolean;
  /** Alguma das quatro consultas falhou -- mesmo critério de `useAnalisesData`. */
  erro: boolean;
  serie: PontoSerieMensal[];
  porSetor: TotalPorNome[];
  porCategoria: TotalPorNome[];
  /** Orçamentos do espaço (mesma janela de mês do filtro padrão de `useOrcamentos`) -- para a comparação orçado × realizado que a página desta janela ainda vai desenhar (Task 16). */
  orcamentos: Orcamento[];
}

/**
 * Dados da aba Análises no modo Empresa, agregados na `janela` (3/6/12 meses).
 *
 * Nada de recorte de permissão no cliente: a RLS já recorta QUAIS transações,
 * setores e categorias chegam aqui -- recodificar a regra aqui duplicaria a
 * fonte de verdade e divergiria dela mais cedo ou mais tarde.
 */
export function useAnalisesEmpresa(janela: Janela): AnalisesEmpresaData {
  const { espacoId } = useEspacoAtivo();
  const hojeISO = hojeLocalISO();

  const { dataInicio, dataFim } = useMemo(() => periodoDaJanela(janela, hojeISO), [janela, hojeISO]);

  const transacoesQuery = useTransacoes({ dataInicio, dataFim });
  const orcamentosQuery = useOrcamentos();
  const setoresQuery = useSetores(espacoId);
  const categoriasQuery = useCategorias();

  const itens = transacoesQuery.data ?? [];
  const setores = setoresQuery.data ?? [];
  const categorias = categoriasQuery.data ?? [];
  const orcamentos = orcamentosQuery.data ?? [];

  const loading =
    transacoesQuery.isLoading ||
    orcamentosQuery.isLoading ||
    setoresQuery.isLoading ||
    categoriasQuery.isLoading;

  const erro =
    transacoesQuery.isError || orcamentosQuery.isError || setoresQuery.isError || categoriasQuery.isError;

  const serie = useMemo(() => serieMensal(itens, janela, hojeISO), [itens, janela, hojeISO]);
  const porSetor = useMemo(() => porSetorNaJanela(itens, setores), [itens, setores]);
  const porCategoria = useMemo(() => porCategoriaNaJanela(itens, categorias), [itens, categorias]);

  return useMemo(
    () => ({ loading, erro, serie, porSetor, porCategoria, orcamentos }),
    [loading, erro, serie, porSetor, porCategoria, orcamentos],
  );
}
