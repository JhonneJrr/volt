/**
 * Seam de dados da aba Análises.
 *
 * Reimplementado sobre o Supabase (via React Query): consome os hooks reais de
 * `lib/hooks` (`useTransacoes`, `useCategorias`, `useMetas`, `useAportes`) e
 * COMPUTA aqui as agregações que a `AnalisesPage` (só leitura) espera. A
 * assinatura pública (`AnalisesData`) NÃO muda — a página e os charts continuam
 * iguais.
 *
 * Agregações derivadas 100% dos dados reais:
 * - `meses`: série contínua (mês a mês, do 1º ao último com movimento). Para
 *   cada mês, `entradas`/`saidas` são a soma das transações do tipo no mês; o
 *   `patrimonio` é o fluxo ACUMULADO (entradas − saídas) mês a mês, partindo de
 *   0 — nada de saldo-base inventado. Meses sem transações no intervalo são
 *   preenchidos com fluxo zero para a curva de patrimônio não "pular".
 * - `categorias`: gasto por categoria de despesa no mês corrente (`atual`, o
 *   último mês da série) vs. o mês anterior (`anterior`, o penúltimo mês
 *   calendário). Só categorias com algum gasto entram (donut/comparativo).
 * - `totalGuardadoMetas`: soma dos aportes das metas não arquivadas.
 * - `metasAtivas`: nº de metas não arquivadas e não concluídas — mesmo critério
 *   dos cards da aba Metas (`metaEstaConcluida`).
 *
 * POUCO/NENHUM DADO: usuário novo pode ter só o mês atual (ou nada). Tudo é
 * tratado sem NaN nem divisão por zero — a página cai no empty state quando
 * `meses` vem vazio, e nos indicadores "—" quando não há base de comparação.
 */
import { useMemo } from 'react';
import { useAportes, useCategorias, useMetas, useTransacoes } from '../../lib/hooks';
import { metaEstaConcluida } from '../../lib/metas';
import type { Categoria, Transacao } from '../../types';
import type { GastoCategoriaAnalise, PontoMesAnalise } from './mock';

export type AnalisesData = {
  loading: boolean;
  /**
   * Alguma das quatro consultas falhou (Important 7 da revisao da Task 12,
   * Ruling 16 -- mudanca ESTRITAMENTE ADITIVA, mesmo padrao do Ruling 10 em
   * `useGastosData`). Sem isto, erro e "zero dado real" chegavam identicos a
   * `AnalisesPage` (`loading:false` + `meses.length===0`), e a tela caia no
   * EmptyState -- "nenhum registro" onde deveria dizer "nao consegui
   * carregar". `AnalisesPage` ja ignorava campos extras (so desestrutura os
   * cinco que usa), entao nenhum call site quebra.
   */
  erro: boolean;
  /** Série histórica (ordenada do mês mais antigo ao mais recente). */
  meses: PontoMesAnalise[];
  /** Gasto por categoria: mês corrente vs. anterior. */
  categorias: GastoCategoriaAnalise[];
  /** Total já guardado em metas (R$). */
  totalGuardadoMetas: number;
  /** Nº de metas ativas (rótulo do indicador). */
  metasAtivas: number;
};

/** Mês (`YYYY-MM`) de uma data `YYYY-MM-DD` (comparável lexicograficamente). */
function mesDe(data: string): string {
  return data.slice(0, 7);
}

/** Retorna o mês calendário seguinte a `YYYY-MM`. */
function proximoMes(mes: string): string {
  const ano = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  const proximo = m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, '0')}`;
  return proximo;
}

/** Retorna o mês calendário anterior a `YYYY-MM`. */
function mesAnteriorDe(mes: string): string {
  const ano = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  return m === 1 ? `${ano - 1}-12` : `${ano}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * Constrói a série mensal contínua a partir das transações. Sem transações →
 * array vazio (a página mostra o empty state).
 */
function construirMeses(transacoes: Transacao[]): PontoMesAnalise[] {
  if (transacoes.length === 0) return [];

  // Fluxo por mês.
  const fluxo = new Map<string, { entradas: number; saidas: number }>();
  let mesMin = '9999-99';
  let mesMax = '0000-00';
  for (const t of transacoes) {
    const mes = mesDe(t.data);
    if (mes < mesMin) mesMin = mes;
    if (mes > mesMax) mesMax = mes;
    const atual = fluxo.get(mes) ?? { entradas: 0, saidas: 0 };
    if (t.tipo === 'entrada') atual.entradas += t.valor;
    else atual.saidas += t.valor;
    fluxo.set(mes, atual);
  }

  // Preenche o intervalo [mesMin, mesMax] mês a mês e acumula o patrimônio.
  const meses: PontoMesAnalise[] = [];
  let acumulado = 0;
  for (let mes = mesMin; ; mes = proximoMes(mes)) {
    const f = fluxo.get(mes) ?? { entradas: 0, saidas: 0 };
    acumulado += f.entradas - f.saidas;
    meses.push({
      mes,
      entradas: f.entradas,
      saidas: f.saidas,
      patrimonio: Math.round(acumulado * 100) / 100,
    });
    if (mes === mesMax) break;
  }
  return meses;
}

/**
 * Gasto por categoria de despesa: `atual` no mês corrente (último da série) vs.
 * `anterior` no mês calendário anterior. Só entram categorias com algum gasto.
 */
function construirCategorias(
  transacoes: Transacao[],
  categorias: Categoria[],
  mesAtual: string | undefined,
): GastoCategoriaAnalise[] {
  if (!mesAtual) return [];
  const mesAnterior = mesAnteriorDe(mesAtual);

  // Soma de saídas por categoria em cada um dos dois meses.
  const atualPorCat = new Map<string, number>();
  const anteriorPorCat = new Map<string, number>();
  for (const t of transacoes) {
    if (t.tipo !== 'saida' || !t.categoria_id) continue;
    const mes = mesDe(t.data);
    if (mes === mesAtual) {
      atualPorCat.set(t.categoria_id, (atualPorCat.get(t.categoria_id) ?? 0) + t.valor);
    } else if (mes === mesAnterior) {
      anteriorPorCat.set(t.categoria_id, (anteriorPorCat.get(t.categoria_id) ?? 0) + t.valor);
    }
  }

  return categorias
    .filter((c) => c.tipo === 'despesa')
    .map((c) => ({
      categoria: c.nome,
      cor: c.cor,
      atual: atualPorCat.get(c.id) ?? 0,
      anterior: anteriorPorCat.get(c.id) ?? 0,
    }))
    .filter((c) => c.atual > 0 || c.anterior > 0)
    .sort((a, b) => b.atual - a.atual);
}

export function useAnalisesData(): AnalisesData {
  // Todas as transações (entradas + saídas) — a base de fluxo e categorias.
  const transacoesQuery = useTransacoes();
  const categoriasQuery = useCategorias();
  const metasQuery = useMetas();
  const aportesQuery = useAportes();

  const transacoes = transacoesQuery.data ?? [];
  const categorias = categoriasQuery.data ?? [];
  const metas = metasQuery.data ?? [];
  const aportes = aportesQuery.data ?? [];

  const loading =
    transacoesQuery.isLoading ||
    categoriasQuery.isLoading ||
    metasQuery.isLoading ||
    aportesQuery.isLoading;

  // Mesmo OR dos quatro `isError` que `useGastosData.ts` ja usa (Ruling 10) --
  // um erro so precisa ser de UMA das quatro para a tela nao poder confiar no
  // que tem em maos.
  const erro =
    transacoesQuery.isError ||
    categoriasQuery.isError ||
    metasQuery.isError ||
    aportesQuery.isError;

  const meses = useMemo(() => construirMeses(transacoes), [transacoes]);

  const categoriasAnalise = useMemo(
    () => construirCategorias(transacoes, categorias, meses.at(-1)?.mes),
    [transacoes, categorias, meses],
  );

  // Total guardado = soma dos aportes das metas não arquivadas.
  const totalGuardadoMetas = useMemo(() => {
    const validas = new Set(metas.filter((m) => m.status !== 'arquivada').map((m) => m.id));
    return aportes.reduce((soma, a) => (validas.has(a.meta_id) ? soma + a.valor : soma), 0);
  }, [metas, aportes]);

  const metasAtivas = useMemo(() => {
    // Soma por meta em centavos inteiros (mesma aritmética do banco), para o
    // derivado concordar com o gatilho — critério único via metaEstaConcluida.
    const centavosPorMeta = new Map<string, number>();
    for (const a of aportes) {
      centavosPorMeta.set(a.meta_id, (centavosPorMeta.get(a.meta_id) ?? 0) + Math.round(a.valor * 100));
    }
    return metas.filter((m) => {
      if (m.status === 'arquivada') return false;
      const guardado = (centavosPorMeta.get(m.id) ?? 0) / 100;
      return !metaEstaConcluida(m, m.valor_alvo > 0 && guardado >= m.valor_alvo);
    }).length;
  }, [metas, aportes]);

  return useMemo(
    () => ({
      loading,
      erro,
      meses,
      categorias: categoriasAnalise,
      totalGuardadoMetas,
      metasAtivas,
    }),
    [loading, erro, meses, categoriasAnalise, totalGuardadoMetas, metasAtivas],
  );
}
