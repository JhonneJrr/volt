import { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { cn } from '../ui/utils';
import { formatBRL, formatPercent } from '../../lib/format';
import { corDaCategoria } from './palette';
import { ChartTooltipRow, ChartTooltipShell } from './ChartTooltip';

export type FatiaCategoria = {
  /** Nome da categoria (exibido na legenda/tooltip). */
  categoria: string;
  /** Valor total gasto na categoria, em reais. Valores ≤ 0 são ignorados. */
  valor: number;
  /** Cor da fatia. Se omitida, é derivada do nome via `corDaCategoria`. */
  cor?: string;
};

export type DonutGastosPorCategoriaProps = {
  data: FatiaCategoria[];
  /** Total exibido no centro. Se omitido, soma os valores das fatias. */
  total?: number;
  /** Rótulo abaixo do total no centro. Padrão: "Total". */
  labelTotal?: string;
  /** Altura da área do gráfico em px. Padrão: 240. */
  altura?: number;
  loading?: boolean;
  className?: string;
};

type FatiaProcessada = FatiaCategoria & { cor: string; percentual: number };

/** Payload que o Recharts injeta no tooltip (tipado apenas com o que usamos). */
type TooltipProps = {
  active?: boolean;
  payload?: Array<{ payload?: FatiaProcessada }>;
};

function DonutTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const fatia = payload[0]?.payload;
  if (!fatia) return null;
  return (
    <ChartTooltipShell>
      <ChartTooltipRow
        cor={fatia.cor}
        rotulo={fatia.categoria}
        valor={formatBRL(fatia.valor)}
        secundario={formatPercent(fatia.percentual)}
      />
    </ChartTooltipShell>
  );
}

/**
 * Donut de gastos por categoria.
 *
 * - Total no centro (valor + rótulo), fatias ordenadas do maior para o menor.
 * - Legenda com swatch + nome + valor + % (a cor NUNCA é o único canal).
 * - Tooltip glass legível com valor e percentual.
 * - Estado vazio dedicado quando não há gastos.
 */
export function DonutGastosPorCategoria({
  data,
  total,
  labelTotal = 'Total',
  altura = 240,
  loading = false,
  className,
}: DonutGastosPorCategoriaProps) {
  const fatias = useMemo<FatiaProcessada[]>(() => {
    const positivas = data.filter((f) => f.valor > 0);
    const soma = positivas.reduce((acc, f) => acc + f.valor, 0);
    return positivas
      .map((f) => ({
        ...f,
        cor: f.cor ?? corDaCategoria(f.categoria),
        percentual: soma > 0 ? f.valor / soma : 0,
      }))
      .sort((a, b) => b.valor - a.valor);
  }, [data]);

  const somaFatias = fatias.reduce((acc, f) => acc + f.valor, 0);
  const totalExibido = total ?? somaFatias;

  if (loading) {
    return (
      <div
        className={cn('flex items-center justify-center', className)}
        style={{ minHeight: altura }}
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Carregando gráfico de gastos por categoria…</span>
        <div
          aria-hidden
          className="size-32 animate-pulse rounded-full border-[14px] border-border-glass"
        />
      </div>
    );
  }

  if (fatias.length === 0) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-3 text-center',
          className,
        )}
        style={{ minHeight: altura }}
      >
        <div
          aria-hidden
          className="size-24 rounded-full border-[14px] border-dashed border-border-glass"
        />
        <div>
          <p className="text-sm font-medium text-text-primary">Nenhum gasto no período</p>
          <p className="text-xs text-text-muted">
            Lance uma despesa para ver a distribuição por categoria.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn('flex flex-col gap-5 sm:flex-row sm:items-center', className)}
    >
      {/* Área do gráfico + total central sobreposto */}
      <div className="relative mx-auto w-full max-w-[260px] shrink-0" style={{ height: altura }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={fatias}
              dataKey="valor"
              nameKey="categoria"
              cx="50%"
              cy="50%"
              innerRadius="66%"
              outerRadius="92%"
              paddingAngle={fatias.length > 1 ? 2 : 0}
              stroke="var(--color-surface-strong)"
              strokeWidth={2}
              isAnimationActive={!window.matchMedia('(prefers-reduced-motion: reduce)').matches}
              animationDuration={900}
              animationBegin={120}
            >
              {fatias.map((f) => (
                <Cell key={f.categoria} fill={f.cor} />
              ))}
            </Pie>
            <Tooltip content={<DonutTooltip />} />
          </PieChart>
        </ResponsiveContainer>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[0.65rem] font-medium uppercase tracking-wide text-text-muted">
            {labelTotal}
          </span>
          <span className="text-lg font-bold tabular-nums text-text-primary sm:text-xl">
            {formatBRL(totalExibido)}
          </span>
        </div>
      </div>

      {/* Legenda: cor + nome + valor + % (informação redundante à cor) */}
      <ul className="flex-1 space-y-2" aria-label="Gastos por categoria">
        {fatias.map((f) => (
          <li key={f.categoria} className="flex items-center gap-2.5 text-sm">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-[4px]"
              style={{ backgroundColor: f.cor }}
            />
            <span className="truncate text-text-secondary">{f.categoria}</span>
            <span className="ml-auto pl-2 font-semibold tabular-nums text-text-primary">
              {formatBRL(f.valor)}
            </span>
            <span className="w-12 shrink-0 text-right text-xs tabular-nums text-text-muted">
              {formatPercent(f.percentual)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
