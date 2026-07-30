import { useId, useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '../ui/utils';
import {
  formatBRL,
  formatBRLCompacto,
  formatMesCurto,
  formatPercent,
} from '../../lib/format';
import { ChartTooltipShell } from './ChartTooltip';

export type PontoPatrimonio = {
  /** Mês no formato `YYYY-MM` (ex.: '2026-07'). */
  mes: string;
  /** Saldo/patrimônio total ACUMULADO ao fim do mês (R$). Pode ser negativo. */
  saldo: number;
};

export type EvolucaoPatrimonioProps = {
  data: PontoPatrimonio[];
  /** Cor da linha/área. Padrão: cor de destaque (accent). */
  cor?: string;
  /** Altura da área do gráfico em px. Padrão: 260. */
  altura?: number;
  loading?: boolean;
  className?: string;
};

/**
 * Converte `YYYY-MM` num `Date` LOCAL (dia 1), evitando o recuo de fuso que
 * `new Date('2026-07')` sofre (interpretado como UTC volta pro mês anterior).
 */
function mesParaData(mes: string): Date {
  const casa = /^(\d{4})-(\d{2})$/.exec(mes);
  if (casa) return new Date(Number(casa[1]), Number(casa[2]) - 1, 1);
  return new Date(mes);
}

type PontoProcessado = {
  mes: string;
  saldo: number;
  rotuloMes: string;
  /** Variação absoluta vs. mês anterior (null no primeiro ponto). */
  variacao: number | null;
  /** Variação relativa vs. mês anterior (null se não computável). */
  variacaoPct: number | null;
};

type TooltipProps = {
  active?: boolean;
  payload?: Array<{ payload?: PontoProcessado }>;
};

function PatrimonioTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const ponto = payload[0]?.payload;
  if (!ponto) return null;

  const temVariacao = ponto.variacao !== null;
  // Patrimônio: SUBIR é bom (positivo/verde), CAIR é ruim (negativo/vermelho).
  const subiu = (ponto.variacao ?? 0) >= 0;

  return (
    <ChartTooltipShell>
      <p className="mb-1.5 font-semibold capitalize text-text-primary">{ponto.rotuloMes}</p>
      <div className="flex items-center gap-2">
        <span className="text-text-secondary">Saldo</span>
        <span className="ml-auto pl-3 font-semibold tabular-nums text-text-primary">
          {formatBRL(ponto.saldo)}
        </span>
      </div>
      {temVariacao ? (
        <div className="mt-1 border-t border-border-glass pt-1">
          <div className="flex items-center gap-2">
            <span className="text-text-secondary">vs. mês anterior</span>
            <span
              className={cn(
                'ml-auto inline-flex items-center gap-1 pl-3 font-semibold tabular-nums',
                subiu ? 'text-positive' : 'text-negative',
              )}
            >
              <span aria-hidden>{subiu ? '▲' : '▼'}</span>
              {formatBRL(ponto.variacao ?? 0)}
              {ponto.variacaoPct !== null ? (
                <span className="text-text-muted">
                  ({formatPercent(ponto.variacaoPct, { sinal: true })})
                </span>
              ) : null}
            </span>
          </div>
        </div>
      ) : null}
    </ChartTooltipShell>
  );
}

/**
 * Evolução do patrimônio — trajetória do saldo total ao longo dos meses.
 *
 * Escolha de layout: ÁREA suave sob uma LINHA, não barras. O saldo total é uma
 * grandeza contínua e acumulada (não uma soma de eventos discretos do mês),
 * então a linha comunica "trajetória" melhor que barras; a área sutil dá peso
 * visual sem competir com o número. A cor padrão é o accent (neutra) — e NÃO o
 * verde de "positivo" —, porque a série pode cair ou ficar negativa e não faz
 * sentido pintar de "positivo" um patrimônio em queda.
 *
 * - Não assume série crescente: o domínio Y acomoda quedas e valores negativos,
 *   com uma linha de referência no zero quando o saldo cruza para o vermelho.
 * - Último ponto destacado (valor atual) com marcador reforçado.
 * - Eixo X mês abreviado pt-BR; eixo Y monetário compacto.
 * - Tooltip glass com saldo do mês e variação (abs. + %) vs. o mês anterior,
 *   onde SUBIR é bom (verde) e CAIR é ruim (vermelho).
 * - Estados de vazio e de carregamento; resumo acessível em tabela sr-only.
 */
export function EvolucaoPatrimonio({
  data,
  cor = 'var(--color-accent)',
  altura = 260,
  loading = false,
  className,
}: EvolucaoPatrimonioProps) {
  const gradientId = useId().replace(/:/g, '');

  const pontos = useMemo<PontoProcessado[]>(() => {
    const ordenada = [...data].sort(
      (a, b) => mesParaData(a.mes).getTime() - mesParaData(b.mes).getTime(),
    );
    return ordenada.map((d, i) => {
      const anterior = i > 0 ? ordenada[i - 1].saldo : null;
      const variacao = anterior === null ? null : d.saldo - anterior;
      const variacaoPct =
        anterior === null || anterior === 0 ? null : (d.saldo - anterior) / Math.abs(anterior);
      return {
        mes: d.mes,
        saldo: d.saldo,
        rotuloMes: formatMesCurto(mesParaData(d.mes)),
        variacao,
        variacaoPct,
      };
    });
  }, [data]);

  const { minY, maxY, temNegativo } = useMemo(() => {
    if (pontos.length === 0) return { minY: 0, maxY: 0, temNegativo: false };
    const valores = pontos.map((p) => p.saldo);
    const bruto = Math.min(...valores);
    const teto = Math.max(...valores);
    const negativo = bruto < 0;
    const span = Math.max(teto - bruto, 1);
    const folga = span * 0.08;
    // Base do gráfico: 0 quando tudo é positivo; senão, um pouco abaixo do mínimo.
    const min = negativo ? bruto - folga : 0;
    const max = teto + folga;
    return { minY: min, maxY: max, temNegativo: negativo };
  }, [pontos]);

  const ultimoIndice = pontos.length - 1;

  if (loading) {
    return (
      <div
        className={cn('flex flex-col justify-end gap-3', className)}
        style={{ minHeight: altura }}
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Carregando evolução do patrimônio…</span>
        <div
          aria-hidden
          className="flex-1 animate-pulse rounded-glass-sm bg-border-glass"
          style={{ minHeight: altura - 24 }}
        />
        <div aria-hidden className="h-3 w-full animate-pulse rounded-pill bg-border-glass" />
      </div>
    );
  }

  if (pontos.length === 0) {
    return (
      <div
        className={cn('flex flex-col items-center justify-center gap-3 text-center', className)}
        style={{ minHeight: altura }}
      >
        <svg
          aria-hidden
          viewBox="0 0 48 32"
          className="text-border-glass"
          style={{ width: 64, height: 44 }}
        >
          <path
            d="M2 24 L14 20 L26 24 L38 10 L46 14"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="4 4"
          />
        </svg>
        <div>
          <p className="text-sm font-medium text-text-primary">Sem histórico de saldo</p>
          <p className="text-xs text-text-muted">
            Conforme os meses passarem, sua evolução patrimonial aparece aqui.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div style={{ height: altura, width: '100%' }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={pontos} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={cor} stopOpacity={0.28} />
                <stop offset="100%" stopColor={cor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="var(--color-border-glass)"
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="rotuloMes"
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }}
              tickMargin={8}
              className="capitalize"
            />
            <YAxis
              width={56}
              domain={[minY, maxY]}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
              tickFormatter={(v: number) => formatBRLCompacto(v)}
            />
            <Tooltip content={<PatrimonioTooltip />} />

            {temNegativo ? (
              <ReferenceLine y={0} stroke="var(--color-text-muted)" strokeDasharray="4 4" />
            ) : null}

            <Area
              type="monotone"
              dataKey="saldo"
              stroke={cor}
              strokeWidth={2.5}
              fill={`url(#${gradientId})`}
              baseValue={minY}
              isAnimationActive={false}
              dot={(props: { cx?: number; cy?: number; index?: number }) => {
                const { cx, cy, index } = props;
                const key = `dot-${index}`;
                if (index !== ultimoIndice || cx == null || cy == null) {
                  return <g key={key} />;
                }
                return (
                  <g key={key}>
                    <circle cx={cx} cy={cy} r={7} fill={cor} fillOpacity={0.18} />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={4}
                      fill={cor}
                      stroke="var(--color-surface-strong)"
                      strokeWidth={2}
                    />
                  </g>
                );
              }}
              activeDot={{
                r: 4,
                fill: cor,
                stroke: 'var(--color-surface-strong)',
                strokeWidth: 2,
              }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Resumo acessível: leitores de tela leem a tabela, não a linha. */}
      <table
        className="sr-only"
        style={{ tableLayout: 'fixed' }}
        aria-label="Evolução do saldo/patrimônio mês a mês"
      >
        <thead>
          <tr>
            <th>Mês</th>
            <th>Saldo</th>
            <th>Variação vs. mês anterior</th>
          </tr>
        </thead>
        <tbody>
          {pontos.map((p) => (
            <tr key={p.mes}>
              <td>{p.rotuloMes}</td>
              <td>{formatBRL(p.saldo)}</td>
              <td>
                {p.variacao === null
                  ? '—'
                  : `${p.variacao >= 0 ? 'subiu' : 'caiu'} ${formatBRL(Math.abs(p.variacao))}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
