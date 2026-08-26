import type { Transacao } from '../types';
import type { Categoria } from '../types';
import type { Setor } from './services/hierarquia';

/**
 * Agregação por janela (3/6/12 meses) da aba Análises no modo Empresa
 * (microprocessos `2.5` — série mensal de fluxo — e `2.6` — apuração por
 * setor/categoria no período, ver `docs/MAPA-DE-PROCESSOS.md`).
 *
 * Funções puras, sem `supabase` e sem React: quem busca os dados é
 * `useAnalisesEmpresa.ts`; este módulo só sabe somar o que recebeu.
 */

export type Janela = 3 | 6 | 12;

/** Centavos inteiros durante a soma; divide só na saída. Float diverge do numeric do Postgres. */
function emCentavos(valor: number): number {
  return Math.round(valor * 100);
}

/**
 * Converte uma data só-data (`YYYY-MM-DD`) num `Date` LOCAL -- nunca
 * `new Date(string)`, que interpreta a string como meia-noite UTC e "volta"
 * um dia no fuso do Brasil (mesmo padrão de `lib/aging.ts:dataLocal`).
 */
function dataLocal(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return new Date(ano ?? 1970, (mes ?? 1) - 1, dia ?? 1);
}

/** Último dia do mês `ano`-`mes` (mês 1-indexado), como `YYYY-MM-DD`. */
function fimDoMes(ano: number, mes: number): string {
  // Dia 0 do mês SEGUINTE é o último dia do mês corrente.
  const ultimoDia = new Date(ano, mes, 0).getDate();
  return `${ano}-${String(mes).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`;
}

/** Primeiro dia do mês `ano`-`mes` (mês 1-indexado), como `YYYY-MM-DD`. */
function inicioDoMes(ano: number, mes: number): string {
  return `${ano}-${String(mes).padStart(2, '0')}-01`;
}

/**
 * O período `[dataInicio, dataFim]` que cobre os últimos `janela` meses
 * INTEIROS, terminando no mês de `hojeISO` (inclusive). Ex.: janela=3 e hoje
 * em agosto/2026 cobre jun/jul/ago inteiros -- não "os últimos 90 dias".
 */
export function periodoDaJanela(
  janela: Janela,
  hojeISO: string,
): { dataInicio: string; dataFim: string } {
  const hoje = dataLocal(hojeISO);
  const anoFim = hoje.getFullYear();
  const mesFim = hoje.getMonth() + 1; // 1-indexado

  // Volta (janela - 1) meses a partir do mês corrente -- `Date` normaliza mês
  // negativo/estourado sozinho (ex.: mês 0 vira dezembro do ano anterior).
  const inicio = new Date(anoFim, mesFim - 1 - (janela - 1), 1);
  const anoInicio = inicio.getFullYear();
  const mesInicio = inicio.getMonth() + 1;

  return {
    dataInicio: inicioDoMes(anoInicio, mesInicio),
    dataFim: fimDoMes(anoFim, mesFim),
  };
}

/** As chaves `YYYY-MM` da janela, em ordem cronológica (mais antigo primeiro). */
function chavesDaJanela(janela: Janela, hojeISO: string): string[] {
  const hoje = dataLocal(hojeISO);
  const anoFim = hoje.getFullYear();
  const mesFim = hoje.getMonth() + 1;

  const chaves: string[] = [];
  for (let i = janela - 1; i >= 0; i--) {
    const d = new Date(anoFim, mesFim - 1 - i, 1);
    chaves.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return chaves;
}

export interface PontoSerieMensal {
  /** `YYYY-MM`, mesmo formato que `PontoFluxoMensal.mes` (`components/charts`). */
  mes: string;
  entradas: number;
  saidas: number;
  /** `entradas - saidas`, somado em centavos -- não subtração de floats. */
  resultado: number;
}

/**
 * Série mensal (`janela` pontos, TODOS presentes -- meses sem movimento
 * entram zerados: um buraco na série mentiria sobre a tendência). O ponto usa
 * os MESMOS nomes de `PontoFluxoMensal` (`components/charts/FluxoMensal.tsx`)
 * -- `mes`/`entradas`/`saidas` -- só ACRESCENTANDO `resultado`, para ser
 * consumido pelo gráfico sem adaptador.
 */
export function serieMensal(itens: Transacao[], janela: Janela, hojeISO: string): PontoSerieMensal[] {
  const chaves = chavesDaJanela(janela, hojeISO);
  const mapa = new Map<string, { entradasCent: number; saidasCent: number }>();
  for (const chave of chaves) mapa.set(chave, { entradasCent: 0, saidasCent: 0 });

  for (const t of itens) {
    const chave = t.data.slice(0, 7);
    const atual = mapa.get(chave);
    if (!atual) continue; // fora da janela -- ignorada, não é erro
    if (t.tipo === 'entrada') atual.entradasCent += emCentavos(t.valor);
    else atual.saidasCent += emCentavos(t.valor);
  }

  return chaves.map((mes) => {
    const v = mapa.get(mes) as { entradasCent: number; saidasCent: number };
    return {
      mes,
      entradas: v.entradasCent / 100,
      saidas: v.saidasCent / 100,
      resultado: (v.entradasCent - v.saidasCent) / 100,
    };
  });
}

export interface TotalPorNome {
  nome: string;
  /** Em reais -- soma feita em centavos por dentro, dividida só na saída. */
  total: number;
}

/**
 * Gasto (só SAÍDAS) por setor dentro da janela já filtrada por quem chama
 * (`itens` já vem recortado por `dataInicio`/`dataFim`). Setor sem nenhuma
 * saída na janela não aparece -- lista pensada para ranking, não para grade
 * fixa (diferente de `serieMensal`, que precisa dos 100% dos meses).
 */
export function porSetorNaJanela(itens: Transacao[], setores: Setor[]): TotalPorNome[] {
  const mapa = new Map<string, number>();
  for (const t of itens) {
    if (t.tipo !== 'saida') continue;
    if (t.setor_id === null) continue;
    mapa.set(t.setor_id, (mapa.get(t.setor_id) ?? 0) + emCentavos(t.valor));
  }
  return setores
    .filter((s) => mapa.has(s.id))
    .map((s) => ({ nome: s.nome, total: (mapa.get(s.id) as number) / 100 }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Gasto (só SAÍDAS) por categoria dentro da janela -- mesmo raciocínio de
 * `porSetorNaJanela`, na outra dimensão (categoria em vez de centro de
 * custo). Categoria sem nenhuma saída na janela não aparece.
 */
export function porCategoriaNaJanela(itens: Transacao[], categorias: Categoria[]): TotalPorNome[] {
  const mapa = new Map<string, number>();
  for (const t of itens) {
    if (t.tipo !== 'saida') continue;
    if (t.categoria_id === null) continue;
    mapa.set(t.categoria_id, (mapa.get(t.categoria_id) ?? 0) + emCentavos(t.valor));
  }
  return categorias
    .filter((c) => mapa.has(c.id))
    .map((c) => ({ nome: c.nome, total: (mapa.get(c.id) as number) / 100 }))
    .sort((a, b) => b.total - a.total);
}
