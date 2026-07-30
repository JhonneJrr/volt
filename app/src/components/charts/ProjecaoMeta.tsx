import { useId, useMemo } from 'react';
import {
  Area,
  ComposedChart,
  CartesianGrid,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '../ui/utils';
import { formatBRL, formatBRLCompacto, formatData, formatMesCurto } from '../../lib/format';
import { calcularProjecaoMeta, type PontoAcumulado } from '../../lib/metas';
import { ChartTooltipRow, ChartTooltipShell } from './ChartTooltip';

/** Ponto da série de aportes acumulados (`data` = `YYYY-MM-DD`). */
export type PontoProjecaoMeta = PontoAcumulado;

export type ProjecaoMetaProps = {
  /** Série do acumulado de aportes ao longo do tempo, rumo ao alvo. */
  data: PontoProjecaoMeta[];
  /** Valor-alvo da meta (R$) — vira a linha de referência horizontal. */
  valorAlvo: number;
  /** Prazo opcional (`YYYY-MM-DD`) — marcado como linha vertical. */
  prazo?: string | null;
  /** Cor de identificação da meta (hex ou var CSS). Padrão: cor de destaque. */
  cor?: string;
  /** Estende o ritmo médio como linha pontilhada até cruzar o alvo. Padrão: true. */
  mostrarProjecao?: boolean;
  /** Altura da área do gráfico em px. Padrão: 260. */
  altura?: number;
  loading?: boolean;
  className?: string;
};

const COR_ALVO = 'var(--color-text-muted)';
const COR_PRAZO = 'var(--color-text-secondary)';

/** Converte `YYYY-MM-DD` num timestamp LOCAL (evita o recuo de fuso do UTC). */
function paraTs(data: string): number {
  const casa = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (casa) return new Date(Number(casa[1]), Number(casa[2]) - 1, Number(casa[3])).getTime();
  return new Date(data).getTime();
}

type PontoGrafico = {
  t: number;
  /** Acumulado real (null nos pontos só de projeção). */
  acumulado: number | null;
  /** Acumulado projetado (null exceto na ponte + destino). */
  projecao: number | null;
};

type TooltipProps = {
  active?: boolean;
  payload?: Array<{ payload?: PontoGrafico }>;
};

function ProjecaoTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const ponto = payload[0]?.payload;
  if (!ponto) return null;
  const ehProjecao = ponto.acumulado === null && ponto.projecao !== null;
  const valor = ponto.acumulado ?? ponto.projecao ?? 0;
  return (
    <ChartTooltipShell>
      <p className="mb-1.5 font-semibold text-text-primary">{formatData(ponto.t)}</p>
      <ChartTooltipRow
        rotulo={ehProjecao ? 'Projeção' : 'Acumulado'}
        valor={formatBRL(valor)}
      />
    </ChartTooltipShell>
  );
}

/** Item de legenda: traço + rótulo (a cor nunca é o único canal). */
function ItemLegenda({
  cor,
  rotulo,
  tracejado,
}: {
  cor: string;
  rotulo: string;
  tracejado?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-text-secondary">
      <span
        aria-hidden
        className="h-0 w-4 shrink-0"
        style={{ borderTop: `2px ${tracejado ? 'dashed' : 'solid'} ${cor}` }}
      />
      {rotulo}
    </span>
  );
}

/**
 * Projeção de meta — acumulado de aportes ao longo do tempo rumo ao alvo.
 *
 * - Área+linha do acumulado REAL até hoje, na cor da meta.
 * - Linha de referência horizontal do valor-alvo ("Alvo R$ x").
 * - Projeção pontilhada estendendo o ritmo médio até cruzar o alvo, dando a
 *   sensação de "nesse ritmo, você chega em ~tal data".
 * - Marcação vertical do prazo, quando houver.
 * - Eixo X temporal em pt-BR (mês abreviado), eixo Y monetário compacto.
 * - Tooltip glass; estados de vazio e de carregamento; resumo acessível.
 */
export function ProjecaoMeta({
  data,
  valorAlvo,
  prazo,
  cor = 'var(--color-accent)',
  mostrarProjecao = true,
  altura = 260,
  loading = false,
  className,
}: ProjecaoMetaProps) {
  const gradientId = useId().replace(/:/g, '');

  const modelo = useMemo(() => {
    // Série real ordenada e higienizada.
    const serie = [...data]
      .filter((p) => Number.isFinite(p.acumulado))
      .sort((a, b) => paraTs(a.data) - paraTs(b.data));

    if (serie.length === 0) {
      return { pontos: [] as PontoGrafico[], projecao: null, temProjecao: false };
    }

    // Reconstrói os aportes (deltas do acumulado) para estimar o ritmo/conclusão.
    const aportes = serie.map((p, i) => ({
      data: p.data,
      valor: i === 0 ? p.acumulado : p.acumulado - serie[i - 1].acumulado,
    }));
    const projecao = calcularProjecaoMeta(aportes, valorAlvo, { prazo });

    const pontos: PontoGrafico[] = serie.map((p, i) => ({
      t: paraTs(p.data),
      acumulado: p.acumulado,
      // Ponte: o último ponto real também ancora a linha de projeção.
      projecao: i === serie.length - 1 ? p.acumulado : null,
    }));

    const temProjecao =
      mostrarProjecao &&
      !projecao.concluida &&
      projecao.dataConclusaoEstimada !== null;

    if (temProjecao && projecao.dataConclusaoEstimada) {
      pontos.push({
        t: paraTs(projecao.dataConclusaoEstimada),
        acumulado: null,
        projecao: valorAlvo,
      });
    }

    return { pontos, projecao, temProjecao };
  }, [data, valorAlvo, prazo, mostrarProjecao]);

  const { pontos, temProjecao } = modelo;

  const dominioX = useMemo(() => {
    if (pontos.length === 0) return undefined;
    const ts = pontos.map((p) => p.t);
    let min = Math.min(...ts);
    let max = Math.max(...ts);
    if (prazo) {
      const tp = paraTs(prazo);
      min = Math.min(min, tp);
      max = Math.max(max, tp);
    }
    return [min, max] as [number, number];
  }, [pontos, prazo]);

  const maxY = useMemo(() => {
    const valores = pontos.flatMap((p) => [p.acumulado ?? 0, p.projecao ?? 0]);
    return Math.max(valorAlvo, ...valores, 0) * 1.08;
  }, [pontos, valorAlvo]);

  if (loading) {
    return (
      <div
        className={cn('flex flex-col justify-end gap-3', className)}
        style={{ minHeight: altura }}
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Carregando projeção da meta…</span>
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
        className={cn(
          'flex flex-col items-center justify-center gap-3 text-center',
          className,
        )}
        style={{ minHeight: altura }}
      >
        <svg
          aria-hidden
          viewBox="0 0 48 32"
          className="text-border-glass"
          style={{ width: 64, height: 44 }}
        >
          <path
            d="M2 26 L16 18 L28 22 L46 6"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="4 4"
          />
        </svg>
        <div>
          <p className="text-sm font-medium text-text-primary">Sem aportes ainda</p>
          <p className="text-xs text-text-muted">
            Registre um aporte para ver a evolução rumo à meta.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <ItemLegenda cor={cor} rotulo="Acumulado" />
        {temProjecao ? <ItemLegenda cor={cor} rotulo="Projeção" tracejado /> : null}
        <ItemLegenda cor={COR_ALVO} rotulo="Alvo" tracejado />
        {prazo ? <ItemLegenda cor={COR_PRAZO} rotulo="Prazo" tracejado /> : null}
      </div>

      <div style={{ height: altura, width: '100%' }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={pontos} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
              dataKey="t"
              type="number"
              scale="time"
              domain={dominioX}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
              tickMargin={8}
              tickFormatter={(v: number) => formatMesCurto(v)}
              className="capitalize"
            />
            <YAxis
              width={56}
              domain={[0, maxY]}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
              tickFormatter={(v: number) => formatBRLCompacto(v)}
            />
            <Tooltip content={<ProjecaoTooltip />} />

            <ReferenceLine
              y={valorAlvo}
              stroke={COR_ALVO}
              strokeDasharray="6 4"
              label={{
                value: `Alvo ${formatBRLCompacto(valorAlvo)}`,
                position: 'insideTopRight',
                fill: 'var(--color-text-muted)',
                fontSize: 11,
              }}
            />
            {prazo ? (
              <ReferenceLine
                x={paraTs(prazo)}
                stroke={COR_PRAZO}
                strokeDasharray="4 4"
                label={{
                  value: 'Prazo',
                  position: 'insideTopLeft',
                  fill: 'var(--color-text-secondary)',
                  fontSize: 11,
                }}
              />
            ) : null}

            <Area
              type="monotone"
              dataKey="acumulado"
              stroke={cor}
              strokeWidth={2.5}
              fill={`url(#${gradientId})`}
              connectNulls={false}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 4, fill: cor, stroke: 'var(--color-surface-strong)', strokeWidth: 2 }}
            />
            {temProjecao ? (
              <Line
                type="linear"
                dataKey="projecao"
                stroke={cor}
                strokeWidth={2}
                strokeDasharray="5 5"
                strokeOpacity={0.75}
                connectNulls
                isAnimationActive={false}
                dot={false}
                activeDot={{ r: 4, fill: cor }}
              />
            ) : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Resumo acessível: leitores de tela leem a tabela, não a linha. */}
      <table
        className="sr-only"
        style={{ tableLayout: 'fixed' }}
        aria-label="Evolução do acumulado de aportes da meta"
      >
        <thead>
          <tr>
            <th>Data</th>
            <th>Acumulado</th>
          </tr>
        </thead>
        <tbody>
          {pontos
            .filter((p) => p.acumulado !== null)
            .map((p) => (
              <tr key={p.t}>
                <td>{formatData(p.t)}</td>
                <td>{formatBRL(p.acumulado ?? 0)}</td>
              </tr>
            ))}
          <tr>
            <td>Alvo</td>
            <td>{formatBRL(valorAlvo)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
