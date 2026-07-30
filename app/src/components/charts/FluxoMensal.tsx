import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '../ui/utils';
import { formatBRL, formatBRLCompacto, formatMesCurto } from '../../lib/format';
import { ChartTooltipRow, ChartTooltipShell } from './ChartTooltip';

export type PontoFluxoMensal = {
  /** Mês no formato `YYYY-MM` (ex.: '2026-07'). */
  mes: string;
  /** Total que entrou no mês (R$). */
  entradas: number;
  /** Total que saiu no mês (R$). */
  saidas: number;
};

export type FluxoMensalProps = {
  data: PontoFluxoMensal[];
  /** Altura da área do gráfico em px. Padrão: 260. */
  altura?: number;
  loading?: boolean;
  className?: string;
};

/** Cores semânticas — as MESMAS usadas no app (StatTile, orçamento). */
const COR_ENTRADA = 'var(--color-positive)';
const COR_SAIDA = 'var(--color-negative)';

type PontoProcessado = PontoFluxoMensal & { rotuloMes: string; saldo: number };

/**
 * Converte `YYYY-MM` num `Date` LOCAL (dia 1), evitando o deslocamento de fuso
 * que `new Date('2026-07')` sofre (é interpretado como UTC e, em UTC-3, volta
 * para junho). Para outros formatos, delega ao construtor padrão.
 */
function mesParaData(mes: string): Date {
  const casa = /^(\d{4})-(\d{2})$/.exec(mes);
  if (casa) return new Date(Number(casa[1]), Number(casa[2]) - 1, 1);
  return new Date(mes);
}

/** Payload que o Recharts injeta no tooltip (tipado só com o que usamos). */
type TooltipProps = {
  active?: boolean;
  payload?: Array<{ payload?: PontoProcessado }>;
};

function FluxoTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const ponto = payload[0]?.payload;
  if (!ponto) return null;
  const saldoPositivo = ponto.saldo >= 0;
  return (
    <ChartTooltipShell>
      <p className="mb-1.5 font-semibold capitalize text-text-primary">{ponto.rotuloMes}</p>
      <div className="space-y-1">
        <ChartTooltipRow
          cor={COR_ENTRADA}
          rotulo="Entradas"
          valor={formatBRL(ponto.entradas)}
        />
        <ChartTooltipRow cor={COR_SAIDA} rotulo="Saídas" valor={formatBRL(ponto.saidas)} />
        <div className="mt-1 border-t border-border-glass pt-1">
          <div className="flex items-center gap-2">
            <span className="text-text-secondary">Saldo</span>
            <span
              className={cn(
                'ml-auto pl-3 font-semibold tabular-nums',
                saldoPositivo ? 'text-positive' : 'text-negative',
              )}
            >
              {formatBRL(ponto.saldo)}
            </span>
          </div>
        </div>
      </div>
    </ChartTooltipShell>
  );
}

/** Item da legenda: swatch + rótulo textual (a cor nunca é o único canal). */
function ItemLegenda({ cor, rotulo }: { cor: string; rotulo: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-text-secondary">
      <span aria-hidden className="size-3 rounded-[4px]" style={{ backgroundColor: cor }} />
      {rotulo}
    </span>
  );
}

/**
 * Fluxo mensal — barras AGRUPADAS de entradas x saídas nos últimos meses.
 *
 * Escolha de layout: barras agrupadas (lado a lado), não divergentes. As duas
 * séries compartilham o MESMO eixo Y começando em zero, então a comparação de
 * magnitude — "entrou mais ou menos que saiu?" e "como evoluiu mês a mês?" — é
 * feita por altura direta, sem espelhamento. O layout divergente (entrada pra
 * cima / saída pra baixo) é elegante mas força o olho a comparar comprimentos
 * em sentidos opostos e desperdiça altura útil sobre o vidro; agrupado lê
 * melhor no mobile estreito.
 *
 * - Cor semântica: entrada = positive (verde), saída = negative (vermelho).
 * - Nunca depende só da cor: legenda com rótulos + tooltip nomeado.
 * - Eixo X com mês abreviado (jul., ago.…); eixo Y monetário compacto (R$ 2 mil).
 * - Tooltip glass com entradas, saídas e saldo do mês.
 * - Estados de vazio e de carregamento (skeleton) dedicados.
 */
export function FluxoMensal({
  data,
  altura = 260,
  loading = false,
  className,
}: FluxoMensalProps) {
  const pontos = useMemo<PontoProcessado[]>(
    () =>
      data.map((d) => ({
        ...d,
        rotuloMes: formatMesCurto(mesParaData(d.mes)),
        saldo: d.entradas - d.saidas,
      })),
    [data],
  );

  const temDados = pontos.some((p) => p.entradas > 0 || p.saidas > 0);

  if (loading) {
    return (
      <div
        className={cn('flex flex-col justify-end gap-3', className)}
        style={{ minHeight: altura }}
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Carregando gráfico de fluxo mensal…</span>
        <div aria-hidden className="flex flex-1 items-end justify-between gap-3 px-1">
          {[0.55, 0.8, 0.45, 0.95, 0.65, 0.75].map((h, i) => (
            <div key={i} className="flex flex-1 items-end justify-center gap-1">
              <div
                className="w-1/2 animate-pulse rounded-t-glass-sm bg-border-glass"
                style={{ height: `${h * 100}%` }}
              />
              <div
                className="w-1/2 animate-pulse rounded-t-glass-sm bg-border-glass"
                style={{ height: `${Math.max(h - 0.2, 0.15) * 100}%` }}
              />
            </div>
          ))}
        </div>
        <div aria-hidden className="h-3 w-full animate-pulse rounded-pill bg-border-glass" />
      </div>
    );
  }

  if (!temDados) {
    return (
      <div
        className={cn('flex flex-col items-center justify-center gap-3 text-center', className)}
        style={{ minHeight: altura }}
      >
        <div aria-hidden className="flex items-end gap-1.5">
          {[0.5, 0.75, 0.4].map((h, i) => (
            <span
              key={i}
              className="w-3 rounded-t-[4px] border border-dashed border-border-glass"
              style={{ height: 48 * h }}
            />
          ))}
        </div>
        <div>
          <p className="text-sm font-medium text-text-primary">Sem movimentações no período</p>
          <p className="text-xs text-text-muted">
            Registre entradas e saídas para ver o fluxo mês a mês.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {/* Legenda: cor + rótulo (informação redundante à cor) */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <ItemLegenda cor={COR_ENTRADA} rotulo="Entradas" />
        <ItemLegenda cor={COR_SAIDA} rotulo="Saídas" />
      </div>

      <div style={{ height: altura, width: '100%' }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={pontos} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barGap={2}>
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
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
              tickFormatter={(v: number) => formatBRLCompacto(v)}
            />
            <Tooltip
              content={<FluxoTooltip />}
              cursor={{ fill: 'var(--color-surface-hover)', radius: 8 }}
            />
            <Bar
              dataKey="entradas"
              name="Entradas"
              fill={COR_ENTRADA}
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
              isAnimationActive={false}
            />
            <Bar
              dataKey="saidas"
              name="Saídas"
              fill={COR_SAIDA}
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Resumo acessível: leitores de tela leem a tabela, não as barras. */}
      <table
        className="sr-only"
        style={{ tableLayout: 'fixed' }}
        aria-label="Fluxo mensal de entradas e saídas"
      >
        <thead>
          <tr>
            <th>Mês</th>
            <th>Entradas</th>
            <th>Saídas</th>
            <th>Saldo</th>
          </tr>
        </thead>
        <tbody>
          {pontos.map((p) => (
            <tr key={p.mes}>
              <td>{p.rotuloMes}</td>
              <td>{formatBRL(p.entradas)}</td>
              <td>{formatBRL(p.saidas)}</td>
              <td>{formatBRL(p.saldo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
