/**
 * Análises (Task 12, microprocesso `2.4` rentabilidade por contrato — ver
 * `docs/MAPA-DE-PROCESSOS.md`). NÃO tem aba própria no Volt Empresa: é esta
 * MESMA tela do app pessoal, vista com o espaço ativo trocado para a empresa
 * (`EspacosCard`, Ajustes) — mesmo padrão que a Task 11 já usou para Metas.
 *
 * ⚠️ `2.4` não tem encaixe literal: este app não modela "contrato" como
 * entidade, então "rentabilidade por contrato" não existe aqui. O que a tela
 * entrega de fato, em qualquer espaço, é o recorte por CATEGORIA que já
 * existia (Comparativo de categorias, gasto por categoria) — o proxy mais
 * próximo, não o microprocesso completo.
 *
 * ⚠️ NÃO duplica `2.6` (orçado × realizado): por Ruling 12, esse comparativo
 * mora na DRE (`OrcadoXRealizado.tsx`), decisão registrada como dívida de
 * posicionamento para a vistoria D13 — não repetida aqui.
 *
 * O "recorte por setor" no espaço de empresa é do BANCO, não desta tela:
 * `useTransacoes`/`useCategorias`/`useMetas`/`useAportes` (usados por
 * `useAnalisesData`) já respeitam o `espacoId` ativo, e o RLS (0032/0037/0038)
 * já filtra as linhas pelo escopo do cargo de quem está logado. Esta página
 * não sabe o que é "escopo" — só renderiza o que a query devolve. Nenhum
 * código de permissão foi acrescentado aqui: seria recodificar o recorte que
 * o banco já faz.
 */
import { useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ChartColumn,
  PartyPopper,
  PiggyBank,
  Rocket,
  Target,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';
import { GlassCard } from '../../../components/ui';
import {
  ComparativoCategorias,
  DonutGastosPorCategoria,
  EvolucaoPatrimonio,
  FluxoMensal,
  StatTile,
} from '../../../components/charts';
import type {
  ComparativoCategoriaItem,
  FatiaCategoria,
  PontoFluxoMensal,
  PontoPatrimonio,
} from '../../../components/charts';
import { formatBRL, formatPercent } from '../../../lib/format';
import { useAnalisesData } from '../useAnalisesData';
import { derivarInsights, taxaPoupanca } from '../insights';
import type { Insight, TomInsight } from '../insights';

/** Janelas de análise disponíveis no seletor de período. */
const JANELAS = [3, 6, 12] as const;
type Janela = (typeof JANELAS)[number];

/**
 * Formata uma diferença de taxas como pontos percentuais: 0.152 → "+15,2 p.p.".
 * Usado no delta da taxa de poupança, onde comparar duas frações em % puro
 * confundiria (não é variação relativa, e sim diferença absoluta de p.p.).
 */
function formatPontosPercentuais(diff: number): string {
  const texto = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  }).format(diff * 100);
  return `${texto} p.p.`;
}

function SeletorPeriodo({
  janela,
  onJanela,
}: {
  janela: Janela;
  onJanela: (j: Janela) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Janela de análise"
      className="inline-flex rounded-pill border border-border-glass bg-surface p-1 backdrop-blur-xl"
    >
      {JANELAS.map((j) => {
        const ativo = j === janela;
        return (
          <button
            key={j}
            type="button"
            role="radio"
            aria-checked={ativo}
            onClick={() => onJanela(j)}
            className={
              'rounded-pill px-3.5 py-1.5 text-sm font-semibold transition-colors duration-[var(--duration-fast)] ease-glass focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ' +
              (ativo
                ? 'bg-accent-strong text-accent-contrast shadow-accent-glow'
                : 'text-text-secondary hover:text-text-primary')
            }
          >
            {j} meses
          </button>
        );
      })}
    </div>
  );
}

const tomInsightClasses: Record<TomInsight, string> = {
  positive: 'bg-positive-soft text-positive',
  negative: 'bg-negative-soft text-negative',
  neutral: 'bg-accent-soft text-accent-strong',
};

/** Nomes Lucide usados pelos insights → componente. Alguns não estão no MAPA_ICONES. */
const ICONE_INSIGHT: Record<string, LucideIcon> = {
  'trending-up': TrendingUp,
  'trending-down': TrendingDown,
  'party-popper': PartyPopper,
  'piggy-bank': PiggyBank,
  rocket: Rocket,
  'triangle-alert': TriangleAlert,
};

function ItemDestaque({ insight }: { insight: Insight }) {
  const IconeComp = ICONE_INSIGHT[insight.icone] ?? TrendingUp;
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden
        className={
          'flex size-9 shrink-0 items-center justify-center rounded-glass-sm ' +
          tomInsightClasses[insight.tom]
        }
      >
        <IconeComp size={20} strokeWidth={2} aria-hidden />
      </span>
      <p className="pt-1 text-sm leading-snug text-text-secondary">{insight.texto}</p>
    </li>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando análises…</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
      <div className="h-80 animate-pulse rounded-glass bg-surface" />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-80 animate-pulse rounded-glass bg-surface" />
        <div className="h-80 animate-pulse rounded-glass bg-surface" />
      </div>
      <div className="h-72 animate-pulse rounded-glass bg-surface" />
    </div>
  );
}

function EmptyState() {
  return (
    <GlassCard className="flex flex-col items-center gap-4 py-16 text-center">
      <span
        aria-hidden
        className="flex size-16 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong"
      >
        <ChartColumn size={32} strokeWidth={2} aria-hidden />
      </span>
      <div>
        <p className="text-lg font-semibold text-text-primary">Ainda não há o que analisar</p>
        <p className="mx-auto mt-1 max-w-xs text-sm text-text-secondary">
          Registre gastos e movimentações por alguns dias e seu panorama financeiro aparece
          aqui — evolução, categorias e tendências.
        </p>
      </div>
    </GlassCard>
  );
}

export function AnalisesPage() {
  const { loading, erro, meses, categorias, totalGuardadoMetas, metasAtivas } = useAnalisesData();
  const [janela, setJanela] = useState<Janela>(6);

  // Recorte da série para a janela em foco (últimos N meses disponíveis).
  const mesesJanela = useMemo(() => meses.slice(-janela), [meses, janela]);

  const mesAtual = meses.length > 0 ? meses[meses.length - 1] : undefined;
  const mesAnterior = meses.length > 1 ? meses[meses.length - 2] : undefined;

  // --- Séries para os gráficos ---
  const evolucaoData = useMemo<PontoPatrimonio[]>(
    () => mesesJanela.map((m) => ({ mes: m.mes, saldo: m.patrimonio })),
    [mesesJanela],
  );
  const fluxoData = useMemo<PontoFluxoMensal[]>(
    () => mesesJanela.map((m) => ({ mes: m.mes, entradas: m.entradas, saidas: m.saidas })),
    [mesesJanela],
  );
  const donutData = useMemo<FatiaCategoria[]>(
    () => categorias.map((c) => ({ categoria: c.categoria, valor: c.atual, cor: c.cor })),
    [categorias],
  );
  const comparativoData = useMemo<ComparativoCategoriaItem[]>(
    () =>
      categorias.map((c) => ({
        categoria: c.categoria,
        cor: c.cor,
        atual: c.atual,
        anterior: c.anterior,
      })),
    [categorias],
  );

  // --- Indicadores-chave ---
  const taxaAtual = taxaPoupanca(mesAtual);
  const taxaAnteriorVal = taxaPoupanca(mesAnterior);

  const taxaDelta = useMemo(() => {
    if (taxaAtual === null || taxaAnteriorVal === null) return undefined;
    const diff = taxaAtual - taxaAnteriorVal;
    const igual = Math.abs(diff) < 0.005;
    const subiu = diff > 0;
    return {
      valor: formatPontosPercentuais(diff),
      direcao: (igual ? 'estavel' : subiu ? 'subiu' : 'desceu') as
        | 'estavel'
        | 'subiu'
        | 'desceu',
      tom: (igual ? 'neutral' : subiu ? 'positive' : 'negative') as
        | 'neutral'
        | 'positive'
        | 'negative',
      descricao: 'vs. mês anterior',
    };
  }, [taxaAtual, taxaAnteriorVal]);

  const patrimonioDelta = useMemo(() => {
    if (!mesAtual || !mesAnterior || mesAnterior.patrimonio === 0) return undefined;
    const variacao = (mesAtual.patrimonio - mesAnterior.patrimonio) / mesAnterior.patrimonio;
    const subiu = mesAtual.patrimonio >= mesAnterior.patrimonio;
    return {
      valor: formatPercent(variacao, { sinal: true }),
      direcao: (subiu ? 'subiu' : 'desceu') as 'subiu' | 'desceu',
      tom: (subiu ? 'positive' : 'negative') as 'positive' | 'negative',
      descricao: 'vs. mês anterior',
    };
  }, [mesAtual, mesAnterior]);

  const mediaGasto = useMemo(() => {
    if (mesesJanela.length === 0) return 0;
    const soma = mesesJanela.reduce((acc, m) => acc + m.saidas, 0);
    return soma / mesesJanela.length;
  }, [mesesJanela]);

  // Sparklines para os KPIs (tendência ao longo da janela).
  const sparkPatrimonio = useMemo(() => mesesJanela.map((m) => m.patrimonio), [mesesJanela]);
  const sparkGasto = useMemo(() => mesesJanela.map((m) => m.saidas), [mesesJanela]);

  const gastoMesVsMedia = mesAtual
    ? {
        valor: mesAtual.saidas <= mediaGasto ? 'Abaixo da média' : 'Acima da média',
        direcao: (mesAtual.saidas <= mediaGasto ? 'desceu' : 'subiu') as 'desceu' | 'subiu',
        tom: (mesAtual.saidas <= mediaGasto ? 'positive' : 'negative') as 'positive' | 'negative',
        descricao: 'gasto do mês atual',
      }
    : undefined;

  const insights = useMemo(
    () => derivarInsights({ meses: mesesJanela, categorias }),
    [mesesJanela, categorias],
  );

  const semDados = meses.length === 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Análises
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Seu panorama financeiro — evolução, categorias e tendências.
          </p>
        </div>
        {!loading && !erro && !semDados ? (
          <SeletorPeriodo janela={janela} onJanela={setJanela} />
        ) : null}
      </header>

      {loading ? (
        <LoadingSkeleton />
      ) : erro ? (
        // Important 7 da revisao da Task 12 (Ruling 16): sem este ramo, uma
        // query em erro chegava como `loading:false` + `meses.length===0` e
        // caia no MESMO `EmptyState` de quem realmente nao tem dado --
        // "nenhum registro" onde deveria dizer "nao consegui carregar".
        // Mesma frase/gramatica que `LancamentosPage.tsx` ja usa (vocabulario
        // de falha unico no app de empresa).
        <GlassCard padding="none">
          <p role="alert" className="p-5 text-sm text-negative">
            Não consegui carregar agora. Recarregue a página.
          </p>
        </GlassCard>
      ) : semDados ? (
        <EmptyState />
      ) : (
        <>
          {/* Indicadores-chave */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Taxa de poupança"
              valor={taxaAtual !== null ? formatPercent(taxaAtual) : '—'}
              cor="var(--color-positive)"
              delta={taxaDelta}
            />
            <StatTile
              label="Patrimônio atual"
              valor={formatBRL(mesAtual?.patrimonio ?? 0)}
              cor="var(--color-accent)"
              delta={patrimonioDelta}
              sparkline={sparkPatrimonio}
            />
            <StatTile
              label="Média de gasto mensal"
              valor={formatBRL(mediaGasto)}
              cor="var(--color-negative)"
              delta={gastoMesVsMedia}
              sparkline={sparkGasto}
            />
            <StatTile
              label="Guardado em metas"
              valor={formatBRL(totalGuardadoMetas)}
              icone={<Target size={18} strokeWidth={2} aria-hidden />}
              cor="var(--color-accent)"
              delta={{
                valor: String(metasAtivas),
                tom: 'neutral',
                descricao: metasAtivas === 1 ? 'meta ativa' : 'metas ativas',
              }}
            />
          </div>

          {/* Ritmo & tendências */}
          {insights.length > 0 ? (
            <GlassCard className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-text-primary">Ritmo &amp; tendências</h2>
                <span className="text-xs text-text-muted">Destaques do período</span>
              </div>
              <ul className="grid gap-4 sm:grid-cols-2">
                {insights.map((insight) => (
                  <ItemDestaque key={insight.id} insight={insight} />
                ))}
              </ul>
            </GlassCard>
          ) : null}

          {/* Evolução do patrimônio */}
          <GlassCard className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-text-primary">
                Evolução do patrimônio
              </h2>
              <span className="text-xs text-text-muted">Últimos {mesesJanela.length} meses</span>
            </div>
            <EvolucaoPatrimonio data={evolucaoData} />
          </GlassCard>

          {/* Fluxo + Categorias */}
          <div className="grid gap-6 lg:grid-cols-2">
            <GlassCard className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-text-primary">Entradas x saídas</h2>
                <span className="text-xs text-text-muted">Fluxo mensal</span>
              </div>
              <FluxoMensal data={fluxoData} />
            </GlassCard>

            <GlassCard className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-text-primary">Gastos por categoria</h2>
                <span className="text-xs text-text-muted">Mês atual</span>
              </div>
              <DonutGastosPorCategoria data={donutData} labelTotal="Gasto" />
            </GlassCard>
          </div>

          {/* Comparativo entre períodos */}
          <GlassCard className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-text-primary">
                Comparativo de categorias
              </h2>
              <span className="text-xs text-text-muted">Onde gastei mais ou menos</span>
            </div>
            <ComparativoCategorias data={comparativoData} />
          </GlassCard>
        </>
      )}
    </div>
  );
}
