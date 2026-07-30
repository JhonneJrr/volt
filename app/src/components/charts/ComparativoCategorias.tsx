import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '../ui/utils';
import { formatBRL, formatBRLCompacto, formatPercent } from '../../lib/format';
import { corDaCategoria } from './palette';
import { ChartTooltipRow, ChartTooltipShell } from './ChartTooltip';

export type ComparativoCategoriaItem = {
  /** Nome da categoria (eixo/legenda/tooltip). */
  categoria: string;
  /** Cor de identidade da categoria. Se omitida, derivada via `corDaCategoria`. */
  cor?: string;
  /** Gasto no período ATUAL (R$). */
  atual: number;
  /** Gasto no período ANTERIOR (R$). */
  anterior: number;
};

export type ComparativoCategoriasProps = {
  data: ComparativoCategoriaItem[];
  /** Rótulo do período atual (legenda/tooltip). Padrão: "Mês atual". */
  labelAtual?: string;
  /** Rótulo do período anterior. Padrão: "Mês anterior". */
  labelAnterior?: string;
  /** Altura fixa; por padrão é calculada a partir do nº de categorias. */
  altura?: number;
  loading?: boolean;
  className?: string;
};

/** Semântica de gasto: SUBIR é ruim (vermelho), CAIR é bom (verde). */
type Direcao = 'subiu' | 'caiu' | 'estavel';

type PontoProcessado = {
  categoria: string;
  cor: string;
  atual: number;
  anterior: number;
  variacao: number;
  variacaoPct: number | null;
  direcao: Direcao;
  /** Cor semântica da variação (independente da cor da categoria). */
  corVariacao: string;
  /** Texto curto colado no fim da barra atual: "▲ 12,3%", "novo", "—". */
  rotuloVariacao: string;
};

const COR_SUBIU = 'var(--color-negative)';
const COR_CAIU = 'var(--color-positive)';
const COR_ESTAVEL = 'var(--color-text-muted)';

const SETA: Record<Direcao, string> = { subiu: '▲', caiu: '▼', estavel: '—' };

function truncar(texto: string, max = 12): string {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

type TooltipProps = {
  active?: boolean;
  payload?: Array<{ payload?: PontoProcessado }>;
};

function ComparativoTooltip({
  active,
  payload,
  labelAtual,
  labelAnterior,
}: TooltipProps & { labelAtual: string; labelAnterior: string }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;

  const textoDirecao =
    p.direcao === 'subiu'
      ? 'gastou mais'
      : p.direcao === 'caiu'
        ? 'gastou menos'
        : 'sem mudança';

  return (
    <ChartTooltipShell>
      <p className="mb-1.5 flex items-center gap-2 font-semibold text-text-primary">
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-[3px]"
          style={{ backgroundColor: p.cor }}
        />
        {p.categoria}
      </p>
      <div className="space-y-1">
        <ChartTooltipRow rotulo={labelAtual} valor={formatBRL(p.atual)} />
        <ChartTooltipRow rotulo={labelAnterior} valor={formatBRL(p.anterior)} />
        <div className="mt-1 border-t border-border-glass pt-1">
          <div className="flex items-center gap-2">
            <span className="text-text-secondary">{textoDirecao}</span>
            <span
              className="ml-auto inline-flex items-center gap-1 pl-3 font-semibold tabular-nums"
              style={{ color: p.corVariacao }}
            >
              <span aria-hidden>{SETA[p.direcao]}</span>
              {formatBRL(Math.abs(p.variacao))}
              {p.variacaoPct !== null ? (
                <span className="opacity-80">
                  ({formatPercent(p.variacaoPct, { sinal: true })})
                </span>
              ) : null}
            </span>
          </div>
        </div>
      </div>
    </ChartTooltipShell>
  );
}

/** Swatch da legenda para "atual" (cheio) vs "anterior" (esmaecido). */
function ItemLegenda({
  rotulo,
  esmaecido,
}: {
  rotulo: string;
  esmaecido?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-text-secondary">
      <span
        aria-hidden
        className="size-3 rounded-[4px] bg-text-secondary"
        style={{ opacity: esmaecido ? 0.35 : 1 }}
      />
      {rotulo}
    </span>
  );
}

/**
 * Comparativo de gasto por categoria entre dois períodos (atual vs. anterior).
 *
 * Escolha de layout: BARRAS HORIZONTAIS AGRUPADAS (atual e anterior lado a lado
 * por categoria) + um INDICADOR DE VARIAÇÃO colado ao fim da barra atual.
 * Justificativa:
 * - Horizontal acomoda nomes de categoria longos sem girar texto e empilha bem
 *   no mobile estreito (uma categoria por faixa, rolagem vertical natural).
 * - Agrupado (não empilhado) mantém as duas grandezas na MESMA base zero, então
 *   "gastei mais ou menos que no mês passado?" é lido por comprimento direto.
 * - Mostrar as duas barras (em vez de só a variação) preserva a magnitude
 *   absoluta de cada período — R$ 900 → R$ 1.000 e R$ 40 → R$ 140 têm variações
 *   relativas parecidas mas pesos muito diferentes no bolso.
 *
 * Cor: a barra usa a COR DA CATEGORIA como identidade — cheia no período atual,
 * esmaecida (35%) no anterior. A VARIAÇÃO tem sinal semântico PRÓPRIO, separado
 * da cor da categoria: como aqui a grandeza é GASTO, SUBIR é ruim (seta ▲
 * vermelha) e CAIR é bom (seta ▼ verde) — o oposto do intuitivo "verde = subir".
 * Isso é reforçado por texto ("gastou mais/menos"), nunca só pela cor.
 *
 * Ordenação: por maior gasto ATUAL (desc). Foca a atenção em onde mais se gasta
 * hoje; ordenar por variação destacaria oscilações de itens irrelevantes.
 *
 * - Eixo de valor monetário compacto; tooltip glass; resumo acessível sr-only.
 */
export function ComparativoCategorias({
  data,
  labelAtual = 'Mês atual',
  labelAnterior = 'Mês anterior',
  altura,
  loading = false,
  className,
}: ComparativoCategoriasProps) {
  const pontos = useMemo<PontoProcessado[]>(() => {
    return data
      .filter((d) => d.atual > 0 || d.anterior > 0)
      .map((d) => {
        const variacao = d.atual - d.anterior;
        const direcao: Direcao =
          variacao > 0 ? 'subiu' : variacao < 0 ? 'caiu' : 'estavel';
        const variacaoPct = d.anterior > 0 ? variacao / d.anterior : null;
        const corVariacao =
          direcao === 'subiu' ? COR_SUBIU : direcao === 'caiu' ? COR_CAIU : COR_ESTAVEL;

        let rotuloVariacao: string;
        if (d.anterior === 0 && d.atual > 0) {
          rotuloVariacao = 'novo';
        } else if (direcao === 'estavel') {
          rotuloVariacao = '—';
        } else {
          const pct = variacaoPct !== null ? formatPercent(variacaoPct, { sinal: true }) : '';
          rotuloVariacao = `${SETA[direcao]} ${pct}`.trim();
        }

        return {
          categoria: d.categoria,
          cor: d.cor ?? corDaCategoria(d.categoria),
          atual: d.atual,
          anterior: d.anterior,
          variacao,
          variacaoPct,
          direcao,
          corVariacao,
          rotuloVariacao,
        };
      })
      .sort((a, b) => b.atual - a.atual);
  }, [data]);

  const maxValor = useMemo(
    () => pontos.reduce((m, p) => Math.max(m, p.atual, p.anterior), 0),
    [pontos],
  );

  const alturaCalculada = altura ?? Math.max(pontos.length * 58 + 28, 180);

  if (loading) {
    return (
      <div
        className={cn('flex flex-col gap-4', className)}
        style={{ minHeight: 220 }}
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Carregando comparativo de categorias…</span>
        {[0.9, 0.7, 0.55, 0.4].map((w, i) => (
          <div key={i} aria-hidden className="flex flex-col gap-1.5">
            <div className="h-2.5 w-24 animate-pulse rounded-pill bg-border-glass" />
            <div
              className="h-3.5 animate-pulse rounded-pill bg-border-glass"
              style={{ width: `${w * 100}%` }}
            />
            <div
              className="h-3.5 animate-pulse rounded-pill bg-border-glass/60"
              style={{ width: `${Math.max(w - 0.2, 0.2) * 100}%` }}
            />
          </div>
        ))}
      </div>
    );
  }

  if (pontos.length === 0) {
    return (
      <div
        className={cn('flex flex-col items-center justify-center gap-3 text-center', className)}
        style={{ minHeight: 200 }}
      >
        <div aria-hidden className="flex flex-col gap-1.5">
          {[40, 28].map((w, i) => (
            <span
              key={i}
              className="h-3 rounded-pill border border-dashed border-border-glass"
              style={{ width: w }}
            />
          ))}
        </div>
        <div>
          <p className="text-sm font-medium text-text-primary">Nada para comparar ainda</p>
          <p className="text-xs text-text-muted">
            Com gastos em dois períodos, a comparação por categoria aparece aqui.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {/* Legenda de período + explicação do sinal semântico da variação. */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <ItemLegenda rotulo={labelAtual} />
          <ItemLegenda rotulo={labelAnterior} esmaecido />
        </div>
        <p className="text-xs text-text-muted">
          <span className="font-semibold text-negative">▲</span> gastou mais que no período
          anterior · <span className="font-semibold text-positive">▼</span> gastou menos
        </p>
      </div>

      <div style={{ height: alturaCalculada, width: '100%' }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={pontos}
            layout="vertical"
            margin={{ top: 4, right: 68, bottom: 0, left: 0 }}
            barCategoryGap="28%"
            barGap={2}
          >
            <CartesianGrid
              horizontal={false}
              stroke="var(--color-border-glass)"
              strokeDasharray="3 3"
            />
            <XAxis
              type="number"
              domain={[0, maxValor * 1.05]}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
              tickFormatter={(v: number) => formatBRLCompacto(v)}
            />
            <YAxis
              type="category"
              dataKey="categoria"
              width={96}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-text-secondary)', fontSize: 12 }}
              tickFormatter={(v: string) => truncar(v)}
              interval={0}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-surface-hover)', radius: 8 }}
              content={
                <ComparativoTooltip labelAtual={labelAtual} labelAnterior={labelAnterior} />
              }
            />
            {/* Anterior primeiro (esmaecido) — referência do passado. */}
            <Bar
              dataKey="anterior"
              name={labelAnterior}
              radius={[0, 4, 4, 0]}
              maxBarSize={16}
              isAnimationActive={false}
              fillOpacity={0.35}
            >
              {pontos.map((p) => (
                <Cell key={p.categoria} fill={p.cor} />
              ))}
            </Bar>
            {/* Atual (cor cheia) + rótulo de variação colado no fim da barra. */}
            <Bar
              dataKey="atual"
              name={labelAtual}
              radius={[0, 4, 4, 0]}
              maxBarSize={16}
              isAnimationActive={false}
            >
              {pontos.map((p) => (
                <Cell key={p.categoria} fill={p.cor} />
              ))}
              <LabelList
                dataKey="atual"
                content={(props: {
                  x?: number | string;
                  y?: number | string;
                  width?: number | string;
                  height?: number | string;
                  index?: number;
                }) => {
                  const { x, y, width, height, index } = props;
                  if (index == null) return <g />;
                  const p = pontos[index];
                  if (!p) return <g />;
                  const nx = Number(x) + Number(width) + 8;
                  const ny = Number(y) + Number(height) / 2;
                  return (
                    <text
                      x={nx}
                      y={ny}
                      dominantBaseline="central"
                      fontSize={11}
                      fontWeight={600}
                      fill={p.corVariacao}
                    >
                      {p.rotuloVariacao}
                    </text>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Resumo acessível: leitores de tela leem a tabela, não as barras. */}
      <table
        className="sr-only"
        style={{ tableLayout: 'fixed' }}
        aria-label="Comparativo de gasto por categoria entre períodos"
      >
        <thead>
          <tr>
            <th>Categoria</th>
            <th>{labelAtual}</th>
            <th>{labelAnterior}</th>
            <th>Variação</th>
          </tr>
        </thead>
        <tbody>
          {pontos.map((p) => (
            <tr key={p.categoria}>
              <td>{p.categoria}</td>
              <td>{formatBRL(p.atual)}</td>
              <td>{formatBRL(p.anterior)}</td>
              <td>
                {p.direcao === 'estavel'
                  ? 'sem mudança'
                  : `${p.direcao === 'subiu' ? 'gastou mais' : 'gastou menos'} ${formatBRL(
                      Math.abs(p.variacao),
                    )}${
                      p.variacaoPct !== null
                        ? ` (${formatPercent(p.variacaoPct, { sinal: true })})`
                        : ''
                    }`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
