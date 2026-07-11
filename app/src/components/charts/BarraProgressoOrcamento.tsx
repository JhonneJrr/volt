import { cn } from '../ui/utils';
import { formatBRL, formatPercent } from '../../lib/format';

export type BarraProgressoOrcamentoProps = {
  /** Rótulo/categoria do orçamento, ex.: "Alimentação". */
  label: string;
  /** Quanto já foi gasto (R$). */
  gasto: number;
  /** Limite/teto do orçamento (R$). */
  limite: number;
  /** Cor da barra dentro do orçamento. Padrão: cor de destaque. */
  cor?: string;
  className?: string;
};

/**
 * Barra de progresso de orçamento por categoria.
 *
 * - Mostra gasto / limite e o % usado.
 * - Ao ultrapassar o limite, muda para a cor de alerta (negative) e exibe o
 *   quanto excedeu — sem depender só da cor (há rótulo textual "excedeu").
 * - Acessível: `role="progressbar"` com `aria-valuenow/min/max` e `aria-valuetext`.
 */
export function BarraProgressoOrcamento({
  label,
  gasto,
  limite,
  cor = 'var(--color-accent)',
  className,
}: BarraProgressoOrcamentoProps) {
  const temLimite = limite > 0;
  const razao = temLimite ? gasto / limite : 0;
  const excedeu = temLimite && gasto > limite;
  const quaseNoLimite = !excedeu && razao >= 0.85;

  const percentualUsado = Math.round(razao * 100);
  const larguraBarra = Math.min(razao, 1) * 100;
  const corBarra = excedeu ? 'var(--color-negative)' : cor;

  const excedente = excedeu ? gasto - limite : 0;
  const valueText = temLimite
    ? `${formatBRL(gasto)} de ${formatBRL(limite)} (${percentualUsado}%${excedeu ? ', excedido' : ''})`
    : `${formatBRL(gasto)} gasto, sem limite definido`;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="truncate font-medium text-text-primary">{label}</span>
        <span className="shrink-0 tabular-nums text-text-secondary">
          {formatBRL(gasto)}
          <span className="text-text-muted"> / {formatBRL(limite)}</span>
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={`Orçamento de ${label}`}
        aria-valuenow={percentualUsado}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={valueText}
        className="h-2.5 w-full overflow-hidden rounded-pill bg-surface-strong ring-1 ring-inset ring-border-glass"
      >
        <div
          className="h-full rounded-pill transition-[width] duration-[var(--duration-slow)] ease-glass"
          style={{ width: `${larguraBarra}%`, backgroundColor: corBarra }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <span
          className={cn(
            'font-semibold tabular-nums',
            excedeu ? 'text-negative' : quaseNoLimite ? 'text-text-primary' : 'text-text-secondary',
          )}
        >
          {temLimite ? formatPercent(razao) : '—'} usado
        </span>
        {excedeu ? (
          <span className="font-semibold text-negative">
            Excedeu {formatBRL(excedente)}
          </span>
        ) : quaseNoLimite ? (
          <span className="text-text-muted">
            Restam {formatBRL(Math.max(limite - gasto, 0))}
          </span>
        ) : temLimite ? (
          <span className="text-text-muted">
            Restam {formatBRL(Math.max(limite - gasto, 0))}
          </span>
        ) : null}
      </div>
    </div>
  );
}
