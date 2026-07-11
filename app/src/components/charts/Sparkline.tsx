import { useId } from 'react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';

export type SparklineProps = {
  /** Série de valores (ex.: gasto diário/semanal). Precisa de ≥2 pontos para desenhar. */
  data: number[];
  /** Cor da linha/preenchimento. Padrão: cor de destaque (accent). */
  cor?: string;
  /** Altura em px. Largura sempre 100% do container. */
  altura?: number;
  className?: string;
  /** Rótulo acessível — a sparkline é decorativa por padrão (aria-hidden). */
  'aria-label'?: string;
};

/**
 * Mini gráfico de tendência sem eixos/legenda, para embutir em cards/KPIs.
 * Puramente visual: por padrão é `aria-hidden`, pois o número que importa já
 * está no rótulo do card. Passe `aria-label` se quiser expô-lo.
 */
export function Sparkline({
  data,
  cor = 'var(--color-accent)',
  altura = 36,
  className,
  'aria-label': ariaLabel,
}: SparklineProps) {
  const gradientId = useId().replace(/:/g, '');
  const pontos = data.map((valor, i) => ({ i, valor }));

  if (data.length < 2) {
    return <div style={{ height: altura }} className={className} aria-hidden />;
  }

  return (
    <div
      className={className}
      style={{ height: altura, width: '100%' }}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={pontos} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={cor} stopOpacity={0.35} />
              <stop offset="100%" stopColor={cor} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="valor"
            stroke={cor}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
