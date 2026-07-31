import type { ReactNode } from 'react';
import { GlassCard } from '../ui/GlassCard';
import { cn } from '../ui/utils';
import { Sparkline } from './Sparkline';

/** Tom semântico do delta — controla a COR, independente da seta. */
export type DeltaTom = 'positive' | 'negative' | 'neutral';

export type StatDelta = {
  /** Texto já formatado da variação, ex.: "+12,3%" ou "R$ 120,00". */
  valor: string;
  /**
   * Direção da SETA (▲/▼/—). Independente do tom: gastar menos pode ser bom
   * (tom positivo) e ainda assim a seta apontar para baixo.
   */
  direcao?: 'subiu' | 'desceu' | 'estavel';
  /** Cor do delta. Padrão: neutral. */
  tom?: DeltaTom;
  /** Contexto acessível/legível, ex.: "vs. mês anterior". */
  descricao?: string;
};

export type StatTileProps = {
  /** Rótulo do indicador, ex.: "Gastos do mês". */
  label: string;
  /** Valor principal já formatado, ex.: "R$ 1.842,30". */
  valor: string;
  /** Variação vs. período anterior. */
  delta?: StatDelta;
  /** Ícone opcional (canto superior direito). */
  icone?: ReactNode;
  /** Cor de acento do ícone/sparkline. Padrão: var(--color-accent). */
  cor?: string;
  /** Série para a mini tendência no rodapé do card. */
  sparkline?: number[];
  /**
   * Índice do balanço da boia (0, 1 ou 2). Cada índice tem duração e atraso
   * diferentes, para os tiles não pulsarem em uníssono. Omitir = tile parado —
   * é o padrão, e o teto é de 3 tiles balançando por tela.
   */
  balanco?: 0 | 1 | 2;
  className?: string;
};

const setaPorDirecao: Record<NonNullable<StatDelta['direcao']>, string> = {
  subiu: '▲',
  desceu: '▼',
  estavel: '—',
};

const classeDoBalanco: Record<0 | 1 | 2, string> = {
  0: 'boia-balanco',
  1: 'boia-balanco boia-balanco-2',
  2: 'boia-balanco boia-balanco-3',
};

const tomClasses: Record<DeltaTom, string> = {
  positive: 'text-positive',
  negative: 'text-negative',
  neutral: 'text-text-muted',
};

/**
 * StatTile — cartão de KPI reutilizável (saldo, entradas, saídas, variação…).
 *
 * O delta separa forma (seta) de significado (cor/tom), para que aumentar um
 * gasto possa ser sinalizado como negativo mesmo com seta para cima. A seta é
 * decorativa; a `descricao` dá o contexto legível por leitores de tela.
 */
export function StatTile({
  label,
  valor,
  delta,
  icone,
  cor = 'var(--color-accent)',
  sparkline,
  balanco,
  className,
}: StatTileProps) {
  return (
    <GlassCard
      padding="none"
      className={cn(
        'flex flex-col gap-3 p-5',
        balanco === undefined ? undefined : classeDoBalanco[balanco],
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-text-secondary">{label}</span>
        {icone ? (
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm"
            style={{ backgroundColor: 'var(--color-accent-soft)', color: cor }}
          >
            {icone}
          </span>
        ) : null}
      </div>

      <p className="num text-2xl font-bold leading-tight text-text-primary">{valor}</p>

      {delta ? (
        <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
          <span className={cn('inline-flex items-center gap-1 font-semibold', tomClasses[delta.tom ?? 'neutral'])}>
            {delta.direcao ? (
              <span aria-hidden>{setaPorDirecao[delta.direcao]}</span>
            ) : null}
            <span className="tabular-nums">{delta.valor}</span>
          </span>
          {delta.descricao ? (
            <span className="text-xs text-text-muted">{delta.descricao}</span>
          ) : null}
        </p>
      ) : null}

      {sparkline && sparkline.length >= 2 ? (
        <Sparkline data={sparkline} cor={cor} altura={32} className="mt-auto pt-1" />
      ) : null}
    </GlassCard>
  );
}
